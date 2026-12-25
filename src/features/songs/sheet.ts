import { and, eq, inArray } from 'drizzle-orm';
import { recordActivity } from '@/lib/activity';
import { getUserSummaries } from '@/lib/auth/accounts';
import { requireActor } from '@/lib/authz';
import type { Db } from '@/lib/db/types';
import { defineOperation } from '@/lib/operations';
import { DomainError } from '@/lib/result';
import { songSheets, songs } from './schema';
import type { SongsCtx } from './service';
import type { SaveSongSheetInput } from './validation';

// Chord sheets (FR-18, ADR-0022): one optional sheet per song, typed by the band, private to the
// band. Reading and saving are member operations, like every other detail of a song.

export const SHEET_OPS = {
  get: defineOperation({ name: 'songs.getSheet', role: 'member', fr: 'FR-18' }),
  save: defineOperation({ name: 'songs.saveSheet', role: 'member', fr: 'FR-18' }),
} as const;

export interface SongSheet {
  body: string;
  /** The key the sheet is written in. */
  key: string | null;
  /** Capo fret, 1 to 11; `null` = no capo. */
  capo: number | null;
  /** Beats per minute. */
  tempo: number | null;
  note: string | null;
  updatedByName: string;
  updatedAt: Date;
}

export interface SongSheetView {
  song: {
    id: string;
    title: string;
    artist: string | null;
    preferredKey: string | null;
    /** Length in seconds, for the play view's "fit to the song" pace; `null` = not known. */
    durationSeconds: number | null;
    archived: boolean;
  };
  /** `null` while nobody has written a sheet for this song. */
  sheet: SongSheet | null;
}

async function loadSongOfBand(db: Db, bandId: string, songId: string) {
  const [row] = await db
    .select({
      id: songs.id,
      title: songs.title,
      artist: songs.artist,
      preferredKey: songs.preferredKey,
      durationSeconds: songs.durationSeconds,
      archivedAt: songs.archivedAt,
    })
    .from(songs)
    .where(and(eq(songs.bandId, bandId), eq(songs.id, songId)))
    .limit(1);
  if (!row) throw new DomainError('NOT_FOUND', 'Song not found.');
  return row;
}

/** The song's sheet for the play view and the editor. Never reveals songs of other bands. */
export async function getSongSheet(
  ctx: SongsCtx,
  input: { songId: string },
): Promise<SongSheetView> {
  const actor = requireActor(ctx.actor, SHEET_OPS.get.role);
  const song = await loadSongOfBand(ctx.db, actor.bandId, input.songId);
  const [row] = await ctx.db
    .select()
    .from(songSheets)
    .where(and(eq(songSheets.bandId, actor.bandId), eq(songSheets.songId, song.id)))
    .limit(1);
  const names = row ? await getUserSummaries(ctx.db, [row.updatedBy]) : new Map();
  return {
    song: {
      id: song.id,
      title: song.title,
      artist: song.artist,
      preferredKey: song.preferredKey,
      durationSeconds: song.durationSeconds,
      archived: song.archivedAt !== null,
    },
    sheet: row
      ? {
          body: row.body,
          key: row.key,
          capo: row.capo,
          tempo: row.tempo,
          note: row.note,
          updatedByName: names.get(row.updatedBy)?.name ?? 'Unknown',
          updatedAt: row.updatedAt,
        }
      : null,
  };
}

/**
 * Write the song's sheet: create it, replace it, or, when the text is empty, remove it
 * (BR-18.5). The whole sheet is replaced; the last save wins. `input.body` is already normalised
 * by the validation schema.
 */
export async function saveSongSheet(
  ctx: SongsCtx,
  input: SaveSongSheetInput,
): Promise<{ saved: boolean }> {
  const actor = requireActor(ctx.actor, SHEET_OPS.save.role);
  const song = await loadSongOfBand(ctx.db, actor.bandId, input.songId);
  const now = ctx.clock.now();
  const where = and(eq(songSheets.bandId, actor.bandId), eq(songSheets.songId, song.id));

  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    if (input.body === '') {
      const removed = await db.delete(songSheets).where(where).returning({ id: songSheets.songId });
      if (removed.length > 0) {
        await recordActivity(db, ctx.clock, actor, {
          verb: 'song.sheet_removed',
          entityType: 'song',
          entityId: song.id,
          summary: (name) => `${name} removed the chord sheet of ${song.title}`,
        });
      }
      return { saved: false };
    }

    const details = {
      body: input.body,
      key: input.key ?? null,
      // "No capo" is stored as null, never as 0.
      capo: input.capo ? input.capo : null,
      tempo: input.tempo ?? null,
      note: input.note ?? null,
      updatedBy: actor.userId,
      updatedAt: now,
    };
    await db
      .insert(songSheets)
      .values({
        songId: song.id,
        bandId: actor.bandId,
        ...details,
        createdBy: actor.userId,
        createdAt: now,
      })
      .onConflictDoUpdate({ target: songSheets.songId, set: details });
    await recordActivity(db, ctx.clock, actor, {
      verb: 'song.sheet_saved',
      entityType: 'song',
      entityId: song.id,
      summary: (name) => `${name} saved the chord sheet of ${song.title}`,
    });
    return { saved: true };
  });
}

/** Which of these songs of the band have a sheet. A read helper: the caller is already authorised. */
export async function songIdsWithSheets(
  db: Db,
  bandId: string,
  songIds: string[],
): Promise<Set<string>> {
  const unique = [...new Set(songIds)];
  if (unique.length === 0) return new Set();
  const rows = await db
    .select({ songId: songSheets.songId })
    .from(songSheets)
    .where(and(eq(songSheets.bandId, bandId), inArray(songSheets.songId, unique)));
  return new Set(rows.map((r) => r.songId));
}
