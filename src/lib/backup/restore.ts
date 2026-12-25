import { count } from 'drizzle-orm';
import {
  bandMembers,
  bands,
  events,
  playlistItems,
  playlists,
  setlistItems,
  setlistItemVotes,
  songSheets,
  songs,
} from '@/db/schema';
import { countUsers, createRestoredUser } from '../auth/accounts';
import { isValidLoginId, loginIdBase, uniqueLoginId } from '../auth/login-id';
import type { Db } from '../db/types';
import { DomainError } from '../result';
import { normalizeStored } from '../text/normalize';
import { EXPORT_VERSION, exportSchema, type BandExport } from './format';

// Disaster recovery (BR-12.3): load an export into an EMPTY database after migrations. There is
// no import in the app itself: the operator runs `npm run db:restore -- export.json`.

export interface RestoreSummary {
  members: number;
  songs: number;
  events: number;
  setlistItems: number;
  votes: number;
  songSheets: number;
  playlists: number;
  /** Login ID of the member who can sign in right away (the first active admin), if a password was given. */
  signInLoginId: string | null;
}

/** Parse and validate the file's content; throws a readable error for anything unexpected. */
export function parseExport(json: string): BandExport {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new DomainError('VALIDATION', 'The file is not valid JSON.');
  }
  const version = (raw as { exportVersion?: unknown } | null)?.exportVersion;
  if (
    version !== 1 &&
    version !== 2 &&
    version !== 3 &&
    version !== 4 &&
    version !== EXPORT_VERSION
  ) {
    throw new DomainError(
      'VALIDATION',
      `This export has version ${String(version)}; this release understands versions 1 to ${EXPORT_VERSION}.`,
    );
  }
  // Older files are brought forward one step at a time.
  let current: unknown = raw;
  if (version === 1) current = upgradeFromV1(current);
  if (version === 1 || version === 2) current = upgradeFromV2(current);
  if (version === 1 || version === 2 || version === 3) current = upgradeFromV3(current);
  if (version !== EXPORT_VERSION) current = upgradeFromV4(current);
  const parsed = exportSchema.safeParse(current);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new DomainError(
      'VALIDATION',
      `The export does not match the expected format (${issue?.path.join('.') ?? 'root'}: ${issue?.message ?? 'invalid'}).`,
    );
  }
  return parsed.data;
}

/**
 * Bring a version 1 file (before login IDs, profiles and the lyrics link) to the shape of version 2:
 * every member gets a login ID from their email, exactly as the 0005 migration gave existing
 * members theirs; the removed song status is dropped. Anything unexpected is left for the schema
 * check that follows to report.
 */
function upgradeFromV1(raw: unknown): unknown {
  const file = raw as { members?: unknown; songs?: unknown };
  const taken = new Set<string>();
  const members = Array.isArray(file.members)
    ? file.members.map((m: Record<string, unknown>) => {
        const email = typeof m.email === 'string' && m.email.trim() !== '' ? m.email : null;
        const source = email ?? (typeof m.name === 'string' ? m.name : '');
        return {
          ...m,
          loginId: uniqueLoginId(loginIdBase(source), taken),
          email,
          avatar: null,
          instruments: null,
          bio: null,
        };
      })
    : file.members;
  const songs = Array.isArray(file.songs)
    ? file.songs.map((s: Record<string, unknown>) => {
        const song: Record<string, unknown> = { ...s, lyricsUrl: null };
        delete song.status;
        return song;
      })
    : file.songs;
  return { ...file, exportVersion: 2, members, songs };
}

/** Version 2 had no chord sheets: a file from then simply has none. */
function upgradeFromV2(raw: unknown): unknown {
  return { ...(raw as object), exportVersion: 3, songSheets: [] };
}

/** Version 3 had no personal playlists: a file from then simply has none. */
function upgradeFromV3(raw: unknown): unknown {
  return { ...(raw as object), exportVersion: 4, playlists: [], playlistItems: [] };
}

/** Version 4 had no song lengths: every song of such a file comes back with "not known". */
function upgradeFromV4(raw: unknown): unknown {
  const file = raw as { songs?: unknown };
  const songs = Array.isArray(file.songs)
    ? file.songs.map((s: Record<string, unknown>) => ({ ...s, durationSeconds: null }))
    : file.songs;
  return { ...file, exportVersion: EXPORT_VERSION, songs };
}

async function isEmpty(db: Db): Promise<boolean> {
  if ((await countUsers(db)) > 0) return false;
  const [b] = await db.select({ n: count() }).from(bands);
  return (b?.n ?? 0) === 0;
}

/** Rows per insert statement where a table can be large. */
const RESTORE_CHUNK = 500;

const date = (value: string) => new Date(value);
const dateOrNull = (value: string | null) => (value ? new Date(value) : null);

/**
 * Insert everything in one transaction, keeping all ids. Members come back without credentials,
 * except the first active admin when `adminPassword` is given; the others get a reset link from
 * that admin (Members page). Refuses a database that already holds data.
 */
export async function restoreExport(
  db: Db,
  data: BandExport,
  options: { adminPassword?: string },
): Promise<RestoreSummary> {
  if (options.adminPassword !== undefined && options.adminPassword.length < 10) {
    throw new DomainError('VALIDATION', 'The admin password needs at least 10 characters.');
  }
  const bootstrap = data.members.find((m) => m.role === 'admin' && m.active);
  if (!bootstrap) {
    throw new DomainError('VALIDATION', 'The export has no active admin, so nobody could sign in.');
  }

  const loginIds = data.members.map((m) => m.loginId);
  if (loginIds.some((id) => !isValidLoginId(id)) || new Set(loginIds).size !== loginIds.length) {
    throw new DomainError(
      'VALIDATION',
      'The export has a member with a missing, invalid or repeated login ID.',
    );
  }

  // A playlist belongs to a member of this file, and an entry to a playlist of this file. (That an
  // entry's song exists is left to the database, as for setlist entries.)
  const memberIds = new Set(data.members.map((m) => m.userId));
  const playlistIds = new Set(data.playlists.map((p) => p.id));
  if (
    data.playlists.some((p) => !memberIds.has(p.ownerId)) ||
    data.playlistItems.some((i) => !playlistIds.has(i.playlistId))
  ) {
    throw new DomainError(
      'VALIDATION',
      'The export has a playlist without its owner, or a playlist entry without its playlist.',
    );
  }

  return db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    if (!(await isEmpty(t))) {
      throw new DomainError(
        'CONFLICT',
        'The database is not empty. Restore only loads into a fresh database that has been migrated.',
      );
    }
    for (const m of data.members) {
      await createRestoredUser(t, {
        id: m.userId,
        name: m.name,
        loginId: m.loginId,
        email: m.email,
        createdAt: date(m.joinedAt),
        ...(m === bootstrap && options.adminPassword ? { password: options.adminPassword } : {}),
      });
    }
    await t.insert(bands).values({
      id: data.band.id,
      name: data.band.name,
      timeZone: data.band.timeZone,
      memberLimit: data.band.memberLimit,
      createdAt: date(data.band.createdAt),
    });
    if (data.members.length) {
      await t.insert(bandMembers).values(
        data.members.map((m) => ({
          bandId: data.band.id,
          userId: m.userId,
          role: m.role,
          active: m.active,
          avatar: m.avatar,
          instruments: m.instruments,
          bio: m.bio,
          joinedAt: date(m.joinedAt),
        })),
      );
    }
    if (data.songs.length) {
      await t.insert(songs).values(
        data.songs.map((s) => ({
          ...s,
          bandId: data.band.id,
          // Derived columns are recomputed rather than trusted from the file.
          normalizedTitle: normalizeStored(s.title),
          normalizedArtist: normalizeStored(s.artist ?? ''),
          archivedAt: dateOrNull(s.archivedAt),
          createdAt: date(s.createdAt),
          updatedAt: date(s.updatedAt),
        })),
      );
    }
    if (data.songSheets.length) {
      await t.insert(songSheets).values(
        data.songSheets.map((s) => ({
          ...s,
          bandId: data.band.id,
          createdAt: date(s.createdAt),
          updatedAt: date(s.updatedAt),
        })),
      );
    }
    if (data.events.length) {
      await t.insert(events).values(
        data.events.map((e) => ({
          ...e,
          bandId: data.band.id,
          startsAt: date(e.startsAt),
          archivedAt: dateOrNull(e.archivedAt),
          createdAt: date(e.createdAt),
          updatedAt: date(e.updatedAt),
        })),
      );
    }
    if (data.setlistItems.length) {
      await t.insert(setlistItems).values(
        data.setlistItems.map((i) => ({
          ...i,
          bandId: data.band.id,
          recordedAt: dateOrNull(i.recordedAt),
          createdAt: date(i.createdAt),
          updatedAt: date(i.updatedAt),
        })),
      );
    }
    if (data.votes.length) {
      await t.insert(setlistItemVotes).values(
        data.votes.map((v) => ({
          ...v,
          bandId: data.band.id,
          createdAt: date(v.createdAt),
          updatedAt: date(v.updatedAt),
        })),
      );
    }
    if (data.playlists.length) {
      await t.insert(playlists).values(
        data.playlists.map((p) => ({
          ...p,
          bandId: data.band.id,
          createdAt: date(p.createdAt),
          updatedAt: date(p.updatedAt),
        })),
      );
    }
    // In parts: members may hold thousands of entries between them, and one statement can carry
    // only so many values.
    for (let start = 0; start < data.playlistItems.length; start += RESTORE_CHUNK) {
      await t.insert(playlistItems).values(
        data.playlistItems.slice(start, start + RESTORE_CHUNK).map((i) => ({
          ...i,
          bandId: data.band.id,
          createdAt: date(i.createdAt),
          updatedAt: date(i.updatedAt),
        })),
      );
    }
    return {
      members: data.members.length,
      songs: data.songs.length,
      events: data.events.length,
      setlistItems: data.setlistItems.length,
      votes: data.votes.length,
      songSheets: data.songSheets.length,
      playlists: data.playlists.length,
      signInLoginId: options.adminPassword ? bootstrap.loginId : null,
    };
  });
}
