import { and, asc, eq, inArray } from 'drizzle-orm';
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
import { recordActivity } from '../activity';
import { getUserSummaries } from '../auth/accounts';
import { requireActor, type Actor } from '../authz';
import type { Clock } from '../clock';
import type { Db } from '../db/types';
import { formatClock } from '../music/duration';
import { defineOperation } from '../operations';
import { DomainError } from '../result';
import { EXPORT_VERSION, type BandExport } from './format';

// Data export (FR-12). It lives in lib because it reads the whole database through the schema
// barrel; it is a read-only cross-cutting concern, not a feature with its own tables.

export const OPS = {
  json: defineOperation({ name: 'export.json', role: 'admin', fr: 'FR-12' }),
  csv: defineOperation({ name: 'export.csv', role: 'admin', fr: 'FR-12' }),
} as const;

export interface BackupCtx {
  db: Db;
  clock: Clock;
  actor: Actor | null;
}

const iso = (d: Date) => d.toISOString();
const isoOrNull = (d: Date | null) => (d ? d.toISOString() : null);

/** Everything the band owns, as plain JSON-able data (BR-12.1). Generated on demand, never stored. */
export async function collectExport(db: Db, bandId: string, now: Date): Promise<BandExport> {
  // All tables are read as of one moment. Read one after the other without this, a song added to
  // a setlist in between would leave the file with a setlist entry whose song is missing, and a
  // backup that cannot be restored (NFR-11).
  return db.transaction(async (tx) => readExport(tx as unknown as Db, bandId, now), {
    isolationLevel: 'repeatable read',
    accessMode: 'read only',
  });
}

async function readExport(db: Db, bandId: string, now: Date): Promise<BandExport> {
  const [band] = await db.select().from(bands).where(eq(bands.id, bandId));
  if (!band) throw new DomainError('NOT_FOUND', 'Band not found.');
  const memberRows = await db
    .select()
    .from(bandMembers)
    .where(eq(bandMembers.bandId, bandId))
    .orderBy(asc(bandMembers.joinedAt), asc(bandMembers.userId));
  const users = await getUserSummaries(
    db,
    memberRows.map((m) => m.userId),
  );
  const songRows = await db
    .select()
    .from(songs)
    .where(eq(songs.bandId, bandId))
    .orderBy(asc(songs.createdAt), asc(songs.id));
  const sheetRows = await db
    .select()
    .from(songSheets)
    .where(eq(songSheets.bandId, bandId))
    .orderBy(asc(songSheets.songId));
  const eventRows = await db
    .select()
    .from(events)
    .where(eq(events.bandId, bandId))
    .orderBy(asc(events.startsAt), asc(events.id));
  const itemRows = await db
    .select()
    .from(setlistItems)
    .where(eq(setlistItems.bandId, bandId))
    .orderBy(asc(setlistItems.eventId), asc(setlistItems.position));
  const voteRows = itemRows.length
    ? await db
        .select()
        .from(setlistItemVotes)
        .where(
          and(
            eq(setlistItemVotes.bandId, bandId),
            inArray(
              setlistItemVotes.setlistItemId,
              itemRows.map((i) => i.id),
            ),
          ),
        )
        .orderBy(asc(setlistItemVotes.createdAt), asc(setlistItemVotes.id))
    : [];
  const playlistRows = await db
    .select()
    .from(playlists)
    .where(eq(playlists.bandId, bandId))
    .orderBy(asc(playlists.createdAt), asc(playlists.id));
  const playlistItemRows = await db
    .select()
    .from(playlistItems)
    .where(eq(playlistItems.bandId, bandId))
    .orderBy(asc(playlistItems.playlistId), asc(playlistItems.position));

  return {
    exportVersion: EXPORT_VERSION,
    exportedAt: iso(now),
    band: {
      id: band.id,
      name: band.name,
      timeZone: band.timeZone,
      memberLimit: band.memberLimit,
      createdAt: iso(band.createdAt),
    },
    members: memberRows.map((m) => ({
      userId: m.userId,
      name: users.get(m.userId)?.name ?? 'Unknown',
      loginId: users.get(m.userId)?.loginId ?? '',
      email: users.get(m.userId)?.email ?? null,
      avatar: m.avatar,
      instruments: m.instruments,
      bio: m.bio,
      role: m.role,
      active: m.active,
      joinedAt: iso(m.joinedAt),
    })),
    songs: songRows.map((s) => ({
      id: s.id,
      title: s.title,
      artist: s.artist,
      chordUrl: s.chordUrl,
      lyricsUrl: s.lyricsUrl,
      youtubeUrl: s.youtubeUrl,
      spotifyUrl: s.spotifyUrl,
      genre: s.genre,
      tags: s.tags,
      preferredKey: s.preferredKey,
      durationSeconds: s.durationSeconds,
      notes: s.notes,
      externalSource: s.externalSource,
      externalId: s.externalId,
      archivedAt: isoOrNull(s.archivedAt),
      createdBy: s.createdBy,
      createdAt: iso(s.createdAt),
      updatedBy: s.updatedBy,
      updatedAt: iso(s.updatedAt),
    })),
    events: eventRows.map((e) => ({
      id: e.id,
      name: e.name,
      type: e.type,
      startsAt: iso(e.startsAt),
      venue: e.venue,
      description: e.description,
      status: e.status,
      archivedAt: isoOrNull(e.archivedAt),
      createdBy: e.createdBy,
      createdAt: iso(e.createdAt),
      updatedBy: e.updatedBy,
      updatedAt: iso(e.updatedAt),
    })),
    setlistItems: itemRows.map((i) => ({
      id: i.id,
      eventId: i.eventId,
      songId: i.songId,
      position: i.position,
      status: i.status,
      plannedKey: i.plannedKey,
      actualKey: i.actualKey,
      planNotes: i.planNotes,
      performanceNotes: i.performanceNotes,
      isUnplanned: i.isUnplanned,
      recordedBy: i.recordedBy,
      recordedAt: isoOrNull(i.recordedAt),
      createdBy: i.createdBy,
      createdAt: iso(i.createdAt),
      updatedBy: i.updatedBy,
      updatedAt: iso(i.updatedAt),
    })),
    songSheets: sheetRows.map((s) => ({
      songId: s.songId,
      body: s.body,
      key: s.key,
      capo: s.capo,
      tempo: s.tempo,
      note: s.note,
      createdBy: s.createdBy,
      createdAt: iso(s.createdAt),
      updatedBy: s.updatedBy,
      updatedAt: iso(s.updatedAt),
    })),
    votes: voteRows.map((v) => ({
      id: v.id,
      setlistItemId: v.setlistItemId,
      userId: v.userId,
      value: v.value,
      createdAt: iso(v.createdAt),
      updatedAt: iso(v.updatedAt),
    })),
    playlists: playlistRows.map((p) => ({
      id: p.id,
      ownerId: p.ownerId,
      name: p.name,
      createdAt: iso(p.createdAt),
      updatedAt: iso(p.updatedAt),
    })),
    playlistItems: playlistItemRows.map((i) => ({
      id: i.id,
      playlistId: i.playlistId,
      songId: i.songId,
      position: i.position,
      note: i.note,
      createdAt: iso(i.createdAt),
      updatedAt: iso(i.updatedAt),
    })),
  };
}

async function logDownload(ctx: BackupCtx, actor: Actor, what: string): Promise<void> {
  await recordActivity(ctx.db, ctx.clock, actor, {
    verb: 'export.downloaded',
    entityType: 'band',
    entityId: actor.bandId,
    summary: (name) => `${name} downloaded the ${what}`,
  });
}

/** The full JSON export. Admin only. */
export async function exportJson(ctx: BackupCtx): Promise<BandExport> {
  const actor = requireActor(ctx.actor, OPS.json.role);
  const data = await collectExport(ctx.db, actor.bandId, ctx.clock.now());
  await logDownload(ctx, actor, 'band data export (JSON)');
  return data;
}

export type CsvKind = 'songs' | 'performances';

/**
 * A CSV cell. Cells starting with `=`, `+`, `-`, `@`, tab or carriage return get a leading `'` so a
 * spreadsheet shows them as text instead of running them as a formula (NFR-08).
 */
export function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const csvLine = (cells: (string | number | boolean | null | undefined)[]) =>
  cells.map(csvCell).join(',');

/** Rows for the Songbook (with play numbers) or the performances list. Pure, for tests and the route. */
export function toCsv(data: BandExport, kind: CsvKind): string {
  if (kind === 'songs') {
    const played = new Map<string, { count: number; last: string; key: string | null }>();
    const eventsById = new Map(data.events.map((e) => [e.id, e]));
    for (const item of data.setlistItems) {
      const event = eventsById.get(item.eventId);
      if (item.status !== 'played' || !event || event.status === 'cancelled') continue;
      const known = played.get(item.songId);
      if (!known) {
        played.set(item.songId, { count: 1, last: event.startsAt, key: item.actualKey });
      } else {
        known.count += 1;
        if (event.startsAt >= known.last) {
          known.last = event.startsAt;
          known.key = item.actualKey;
        }
      }
    }
    const lines = [
      csvLine([
        'Title',
        'Artist',
        'Preferred key',
        'Genre',
        'Tags',
        'Chords link',
        'Lyrics link',
        'YouTube link',
        'Spotify link',
        'Notes',
        'Archived',
        'Times played',
        'Last played',
        'Last key',
        // Added last, so the columns a saved spreadsheet import knows keep their places.
        'Length',
      ]),
    ];
    for (const s of data.songs) {
      const p = played.get(s.id);
      lines.push(
        csvLine([
          s.title,
          s.artist,
          s.preferredKey,
          s.genre,
          s.tags.join('; '),
          s.chordUrl,
          s.lyricsUrl,
          s.youtubeUrl,
          s.spotifyUrl,
          s.notes,
          s.archivedAt ? 'yes' : 'no',
          p?.count ?? 0,
          p?.last ?? '',
          p?.key,
          s.durationSeconds ? formatClock(s.durationSeconds) : '',
        ]),
      );
    }
    return `${lines.join('\r\n')}\r\n`;
  }

  const songsById = new Map(data.songs.map((s) => [s.id, s]));
  const eventsById = new Map(data.events.map((e) => [e.id, e]));
  const lines = [
    csvLine([
      'Event date',
      'Event',
      'Event status',
      'Position',
      'Song',
      'Artist',
      'Result',
      'Planned key',
      'Key played',
      'Not planned',
      'Notes',
    ]),
  ];
  const rows = data.setlistItems
    .filter((i) => i.status !== 'planned')
    .flatMap((i) => {
      const event = eventsById.get(i.eventId);
      return event ? [{ item: i, event }] : [];
    })
    .sort(
      (a, b) =>
        a.event.startsAt.localeCompare(b.event.startsAt) || a.item.position - b.item.position,
    );
  for (const { item, event } of rows) {
    const song = songsById.get(item.songId);
    lines.push(
      csvLine([
        event.startsAt,
        event.name,
        event.status,
        item.position,
        song?.title,
        song?.artist,
        item.status,
        item.plannedKey,
        item.actualKey,
        item.isUnplanned ? 'yes' : 'no',
        item.performanceNotes,
      ]),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}

/** The CSV export of the Songbook or of the performances. Admin only. */
export async function exportCsv(ctx: BackupCtx, kind: CsvKind): Promise<string> {
  const actor = requireActor(ctx.actor, OPS.csv.role);
  const data = await collectExport(ctx.db, actor.bandId, ctx.clock.now());
  await logDownload(ctx, actor, kind === 'songs' ? 'Songbook (CSV)' : 'performances (CSV)');
  return toCsv(data, kind);
}
