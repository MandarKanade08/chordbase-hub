import { desc, eq } from 'drizzle-orm';
import { recordActivity } from '@/lib/activity';
import { requireActor, type Actor } from '@/lib/authz';
import type { Db } from '@/lib/db/types';
import { defineOperation } from '@/lib/operations';
import { consume, rateLimitKey, type RateLimitRule } from '@/lib/rate-limit';
import { DomainError } from '@/lib/result';
import { cleanValues, IMPORT_FIELDS, IMPORT_LIMITS, type ImportField } from './import-file';
import type { ImportValues } from './import-file';
import { SongMatcher, type Match, type MatchReason } from './import-match';
import { songs } from './schema';
import { lockSongList, newSongRow, type SongsCtx } from './service';
import {
  createSongInputSchema,
  type CheckImportInput,
  type CreateSongInput,
  type ImportSongsInput,
} from './validation';

// Bulk upload, on the server (FR-20, ADR-0029). `checkImport` tells the review screen what is
// wrong with each song and which songs the band already has; it saves nothing. `importSongs` saves
// the songs the member chose. It repeats every check, because time has passed and because the
// request comes from a browser: nothing it says about a song is taken on trust.

export const IMPORT_OPS = {
  check: defineOperation({ name: 'songs.checkImport', role: 'member', fr: 'FR-20' }),
  run: defineOperation({ name: 'songs.import', role: 'member', fr: 'FR-20' }),
} as const;

/** Per member. Every correction on the review screen is a check, so there is ample room for them. */
export const IMPORT_RATES = {
  check: { max: 60, windowMs: 60_000 },
  run: { max: 20, windowMs: 10 * 60_000 },
} as const;

export type ImportStatus = 'ready' | 'possible' | 'duplicate' | 'error';

/** A song the band has that looks like the one in the list. */
export interface SongbookMatch {
  id: string;
  title: string;
  artist: string | null;
  archived: boolean;
  reason: MatchReason;
}

export interface ImportVerdict {
  row: number;
  status: ImportStatus;
  errors: Partial<Record<ImportField, string>>;
  matches: SongbookMatch[];
  /** Earlier rows of the same list that look like this one. */
  repeats: { row: number; reason: MatchReason }[];
}

interface KnownSong {
  id: string;
  title: string;
  artist: string | null;
  archived: boolean;
}

interface ListedSong {
  row: number;
  title: string;
  artist?: string;
}

async function limitRate(ctx: SongsCtx, actor: Actor, what: string, rule: RateLimitRule) {
  const limit = await consume(ctx.db, ctx.clock, rateLimitKey(what, actor.userId), rule);
  if (limit.allowed) return;
  throw new DomainError(
    'RATE_LIMITED',
    `That was a lot in a short time. Try again in ${limit.retryAfterSeconds} seconds; your list stays as it is.`,
    { details: { retryAfterSeconds: limit.retryAfterSeconds } },
  );
}

/**
 * The band's songs, archived ones included, ready to be compared. Newest first, so that a song
 * added a moment ago is among the look-alikes even when there are more than a row can show.
 */
async function loadSongbook(db: Db, bandId: string): Promise<SongMatcher<KnownSong>> {
  const rows = await db
    .select({
      id: songs.id,
      title: songs.title,
      artist: songs.artist,
      archivedAt: songs.archivedAt,
    })
    .from(songs)
    .where(eq(songs.bandId, bandId))
    .orderBy(desc(songs.createdAt), desc(songs.id));
  return new SongMatcher(
    rows.map(({ archivedAt, ...song }) => ({ ...song, archived: archivedAt !== null })),
  );
}

/** One song of the list through the rules of the add-song form. */
function readRow(
  raw: ImportValues,
): { song: CreateSongInput } | { errors: Partial<Record<ImportField, string>> } {
  const parsed = createSongInputSchema.safeParse(cleanValues(raw).values);
  if (parsed.success) return { song: parsed.data };
  const errors: Partial<Record<ImportField, string>> = {};
  for (const issue of parsed.error.issues) {
    const field = IMPORT_FIELDS.find((name) => name === issue.path[0]);
    // The first message per field is the one a form shows.
    if (field && !errors[field]) errors[field] = messageFor(field, raw, issue.message);
  }
  return { errors };
}

const messageFor = (field: ImportField, raw: ImportValues, message: string) =>
  field === 'title' && !raw.title?.trim() ? 'This song has no title.' : message;

const errorVerdict = (row: number, errors: ImportVerdict['errors']): ImportVerdict => ({
  row,
  status: 'error',
  errors,
  matches: [],
  repeats: [],
});

function judge(
  row: number,
  song: CreateSongInput,
  songbook: SongMatcher<KnownSong>,
  earlier: SongMatcher<ListedSong>,
): ImportVerdict {
  const inSongbook: Match<KnownSong>[] = songbook.find(song).slice(0, IMPORT_LIMITS.matches);
  const inList: Match<ListedSong>[] = earlier.find(song).slice(0, IMPORT_LIMITS.matches);
  const all = [...inSongbook, ...inList];
  return {
    row,
    status: all.some((m) => m.reason === 'same')
      ? 'duplicate'
      : all.length > 0
        ? 'possible'
        : 'ready',
    errors: {},
    matches: inSongbook.map((m) => ({ ...m.song, reason: m.reason })),
    repeats: inList.map((m) => ({ row: m.song.row, reason: m.reason })),
  };
}

/** What the review screen shows about each song. Saves nothing. */
export async function checkImport(
  ctx: SongsCtx,
  input: CheckImportInput,
): Promise<ImportVerdict[]> {
  const actor = requireActor(ctx.actor, IMPORT_OPS.check.role);
  await limitRate(ctx, actor, 'song-import-check', IMPORT_RATES.check);
  const songbook = await loadSongbook(ctx.db, actor.bandId);
  const earlier = new SongMatcher<ListedSong>();
  return input.songs.map(({ row, values }) => {
    const read = readRow(values);
    if ('errors' in read) return errorVerdict(row, read.errors);
    const verdict = judge(row, read.song, songbook, earlier);
    earlier.add({ row, title: read.song.title, artist: read.song.artist });
    return verdict;
  });
}

export interface ImportResult {
  added: { row: number; id: string }[];
  /** Songs that were chosen but not added, with the reason as the review screen shows it. */
  skipped: ImportVerdict[];
}

/** Rows per INSERT: PostgreSQL takes at most 65,535 values in one statement. */
const INSERT_ROWS = 200;

/**
 * Add the chosen songs, in one transaction. A song is left out, never the whole list, when it is
 * not valid or when it looks like a song the member has not been shown: added by somebody else
 * since the check, or by this same request sent twice. A look-alike the member did see and chose
 * anyway is added: other versions are allowed (BR-03.1).
 */
export async function importSongs(ctx: SongsCtx, input: ImportSongsInput): Promise<ImportResult> {
  const actor = requireActor(ctx.actor, IMPORT_OPS.run.role);
  await limitRate(ctx, actor, 'song-import', IMPORT_RATES.run);
  const now = ctx.clock.now();
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    await lockSongList(db);
    const songbook = await loadSongbook(db, actor.bandId);
    const accepted = new SongMatcher<ListedSong>();
    const fresh: { row: number; song: CreateSongInput }[] = [];
    const skipped: ImportVerdict[] = [];
    for (const { row, values, seen, repeatOk } of input.songs) {
      const read = readRow(values);
      if ('errors' in read) {
        skipped.push(errorVerdict(row, read.errors));
        continue;
      }
      const verdict = judge(row, read.song, songbook, accepted);
      const news = verdict.matches.some((match) => !seen.includes(match.id));
      if (news || (verdict.repeats.length > 0 && !repeatOk)) {
        skipped.push(verdict);
        continue;
      }
      accepted.add({ row, title: read.song.title, artist: read.song.artist });
      fresh.push({ row, song: read.song });
    }

    const added: ImportResult['added'] = [];
    for (let start = 0; start < fresh.length; start += INSERT_ROWS) {
      const part = fresh.slice(start, start + INSERT_ROWS);
      const rows = await db
        .insert(songs)
        .values(part.map(({ song }, index) => newSongRow(actor, song, now, start + index)))
        .returning({ id: songs.id });
      if (rows.length !== part.length) throw new Error('song insert returned too few rows');
      rows.forEach(({ id }, index) => {
        const row = part[index]?.row;
        if (row !== undefined) added.push({ row, id });
      });
    }
    if (added.length > 0) {
      await recordActivity(db, ctx.clock, actor, {
        verb: 'song.bulk_added',
        entityType: 'band',
        entityId: actor.bandId,
        summary: (name) =>
          `${name} added ${added.length} song${added.length === 1 ? '' : 's'} by bulk upload`,
      });
    }
    return { added, skipped };
  });
}
