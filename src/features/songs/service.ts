import { and, asc, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import { recordActivity } from '@/lib/activity';
import { getUserSummaries } from '@/lib/auth/accounts';
import { requireActor, type Actor } from '@/lib/authz';
import type { Clock } from '@/lib/clock';
import type { Db } from '@/lib/db/types';
import { defineOperation } from '@/lib/operations';
import { DomainError } from '@/lib/result';
import { escapeLike, normalizeForMatch, normalizeStored } from '@/lib/text/normalize';
import { loadSongHistory, playExpressions, playFilterCondition, type SongHistory } from './plays';
import { songs, type SongRow } from './schema';
import { songIdsWithSheets } from './sheet';
import { STARTER_SONGS, type StarterSong } from './starter-songbook';
import {
  createSongInputSchema,
  type CreateSongInput,
  type ListSongsInput,
  type UpdateSongInput,
} from './validation';

export interface SongsCtx {
  db: Db;
  clock: Clock;
  actor: Actor | null;
}

export const OPS = {
  list: defineOperation({ name: 'songs.list', role: 'member', fr: 'FR-03' }),
  facets: defineOperation({ name: 'songs.facets', role: 'member', fr: 'FR-03' }),
  get: defineOperation({ name: 'songs.get', role: 'member', fr: 'FR-03' }),
  checkDuplicates: defineOperation({ name: 'songs.checkDuplicates', role: 'member', fr: 'FR-03' }),
  create: defineOperation({ name: 'songs.create', role: 'member', fr: 'FR-03' }),
  update: defineOperation({ name: 'songs.update', role: 'member', fr: 'FR-03' }),
  setLink: defineOperation({ name: 'songs.setLink', role: 'member', fr: 'FR-03' }),
  addStarter: defineOperation({ name: 'songs.addStarter', role: 'admin', fr: 'FR-03' }),
  archive: defineOperation({ name: 'songs.archive', role: 'admin', fr: 'FR-03' }),
  restore: defineOperation({ name: 'songs.restore', role: 'admin', fr: 'FR-03' }),
} as const;

export interface SongSummary {
  id: string;
  title: string;
  artist: string | null;
  genre: string | null;
  tags: string[];
  preferredKey: string | null;
  archived: boolean;
  createdAt: Date;
}

/** A Songbook list row: the summary plus its derived play numbers (FR-09). */
export interface SongListItem extends SongSummary {
  /** The song has a chord sheet typed in the app (FR-18): the row then opens it. */
  hasSheet: boolean;
  chordUrl: string | null;
  lyricsUrl: string | null;
  youtubeUrl: string | null;
  spotifyUrl: string | null;
  timesPlayed: number;
  lastPlayedAt: Date | null;
  lastKey: string | null;
}

export interface SongDetail extends SongSummary, SongHistory {
  /** The song has a chord sheet typed in the app (FR-18). */
  hasSheet: boolean;
  chordUrl: string | null;
  lyricsUrl: string | null;
  youtubeUrl: string | null;
  spotifyUrl: string | null;
  /** Length in seconds; `null` = not known (BR-03.13). */
  durationSeconds: number | null;
  notes: string | null;
  externalSource: string | null;
  externalId: string | null;
  createdByName: string;
  updatedByName: string;
  updatedAt: Date;
  archivedAt: Date | null;
}

export interface DuplicateMatch {
  id: string;
  title: string;
  artist: string | null;
  archived: boolean;
}

function summarize(row: SongRow): SongSummary {
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    genre: row.genre,
    tags: row.tags,
    preferredKey: row.preferredKey,
    archived: row.archivedAt !== null,
    createdAt: row.createdAt,
  };
}

const describeSong = (title: string, artist: string | null | undefined) =>
  artist ? `${title} (${artist})` : title;

/** Load a song of the caller's band or fail. Never reveals songs of other bands. */
async function loadSong(db: Db, bandId: string, id: string): Promise<SongRow> {
  const rows = await db
    .select()
    .from(songs)
    .where(and(eq(songs.bandId, bandId), eq(songs.id, id)))
    .limit(1);
  const row = rows[0];
  if (!row) throw new DomainError('NOT_FOUND', 'Song not found.');
  return row;
}

// ---- Duplicate guard (BR-03.1) ---------------------------------------------------------------

/**
 * Likely duplicates of a title/artist among the band's songs, archived included.
 * Two songs match when their titles are equal after dropping qualifiers such as "(Live)", and
 * their artists are equal or at least one artist is unknown. Compared in memory: a band has at
 * most a few thousand songs, and the rules (spec 04) are easier to test as plain functions.
 */
export interface SongKeyRow {
  id: string;
  title: string;
  artist: string | null;
  archivedAt: Date | null;
}

/** Every song of the band (archived included) with just the fields needed for matching. */
export async function loadSongKeys(db: Db, bandId: string): Promise<SongKeyRow[]> {
  return db
    .select({
      id: songs.id,
      title: songs.title,
      artist: songs.artist,
      archivedAt: songs.archivedAt,
    })
    .from(songs)
    .where(eq(songs.bandId, bandId));
}

/**
 * The title as compared by the duplicate rule. A title made only of things the normalisation
 * drops ("(Live)", "!!!") would compare as empty and never match anything, so it is compared as
 * typed instead.
 */
const matchKey = (title: string) => normalizeForMatch(title) || title.trim().toLowerCase();

/** The duplicate rule (BR-03.1) applied to already loaded rows. */
export function matchDuplicates(
  rows: SongKeyRow[],
  input: { title: string; artist?: string | null },
  excludeId?: string,
): DuplicateMatch[] {
  const title = matchKey(input.title);
  if (!title) return [];
  const artist = normalizeForMatch(input.artist ?? '');
  return rows
    .filter((row) => {
      if (row.id === excludeId) return false;
      if (matchKey(row.title) !== title) return false;
      const other = normalizeForMatch(row.artist ?? '');
      return !artist || !other || artist === other;
    })
    .map((row) => ({
      id: row.id,
      title: row.title,
      artist: row.artist,
      archived: row.archivedAt !== null,
    }));
}

export async function findDuplicates(
  db: Db,
  bandId: string,
  input: { title: string; artist?: string | null },
  excludeId?: string,
): Promise<DuplicateMatch[]> {
  if (!matchKey(input.title)) return [];
  return matchDuplicates(await loadSongKeys(db, bandId), input, excludeId);
}

export async function checkDuplicates(
  ctx: SongsCtx,
  input: { title: string; artist?: string },
): Promise<DuplicateMatch[]> {
  const actor = requireActor(ctx.actor, OPS.checkDuplicates.role);
  return findDuplicates(ctx.db, actor.bandId, input);
}

// ---- Commands --------------------------------------------------------------------------------

export async function createSong(ctx: SongsCtx, input: CreateSongInput): Promise<SongSummary> {
  const actor = requireActor(ctx.actor, OPS.create.role);
  if (!input.confirmNotDuplicate) {
    const matches = await findDuplicates(ctx.db, actor.bandId, input);
    if (matches.length > 0) {
      throw new DomainError('CONFLICT', 'This looks like a song you already have.', {
        details: { matches },
      });
    }
  }
  const now = ctx.clock.now();
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const [row] = await db
      .insert(songs)
      .values({
        bandId: actor.bandId,
        title: input.title,
        artist: input.artist ?? null,
        normalizedTitle: normalizeStored(input.title),
        normalizedArtist: normalizeStored(input.artist ?? ''),
        chordUrl: input.chordUrl ?? null,
        lyricsUrl: input.lyricsUrl ?? null,
        youtubeUrl: input.youtubeUrl ?? null,
        spotifyUrl: input.spotifyUrl ?? null,
        genre: input.genre ?? null,
        tags: input.tags,
        preferredKey: input.preferredKey ?? null,
        durationSeconds: input.duration ?? null,
        notes: input.notes ?? null,
        externalSource: input.externalSource ?? null,
        externalId: input.externalId ?? null,
        createdBy: actor.userId,
        createdAt: now,
        updatedBy: actor.userId,
        updatedAt: now,
      })
      .returning();
    if (!row) throw new Error('song insert returned no row');
    await recordActivity(db, ctx.clock, actor, {
      verb: 'song.added',
      entityType: 'song',
      entityId: row.id,
      summary: (name) => `${name} added ${describeSong(row.title, row.artist)}`,
    });
    return summarize(row);
  });
}

/** Replaces all member-editable fields (the edit form always posts every field). */
export async function updateSong(ctx: SongsCtx, input: UpdateSongInput): Promise<SongSummary> {
  const actor = requireActor(ctx.actor, OPS.update.role);
  await loadSong(ctx.db, actor.bandId, input.id);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const [row] = await db
      .update(songs)
      .set({
        title: input.title,
        artist: input.artist ?? null,
        normalizedTitle: normalizeStored(input.title),
        normalizedArtist: normalizeStored(input.artist ?? ''),
        chordUrl: input.chordUrl ?? null,
        lyricsUrl: input.lyricsUrl ?? null,
        youtubeUrl: input.youtubeUrl ?? null,
        spotifyUrl: input.spotifyUrl ?? null,
        genre: input.genre ?? null,
        tags: input.tags,
        preferredKey: input.preferredKey ?? null,
        durationSeconds: input.duration ?? null,
        notes: input.notes ?? null,
        updatedBy: actor.userId,
        updatedAt: ctx.clock.now(),
      })
      .where(and(eq(songs.bandId, actor.bandId), eq(songs.id, input.id)))
      .returning();
    if (!row) throw new DomainError('NOT_FOUND', 'Song not found.');
    await recordActivity(db, ctx.clock, actor, {
      verb: 'song.updated',
      entityType: 'song',
      entityId: row.id,
      summary: (name) => `${name} updated ${describeSong(row.title, row.artist)}`,
    });
    return summarize(row);
  });
}

const LINK_NAMES = { chordUrl: 'chords', lyricsUrl: 'lyrics' } as const;

/**
 * Save (or, with no `url`, remove) one link of a song without touching its other fields: what the
 * song page does after a member found the chords or the lyrics (BR-03.8, BR-03.11).
 */
export async function setSongLink(
  ctx: SongsCtx,
  input: { id: string; field: keyof typeof LINK_NAMES; url?: string },
): Promise<SongSummary> {
  const actor = requireActor(ctx.actor, OPS.setLink.role);
  const current = await loadSong(ctx.db, actor.bandId, input.id);
  const url = input.url ?? null;
  if (current[input.field] === url) return summarize(current);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const [row] = await db
      .update(songs)
      .set({ [input.field]: url, updatedBy: actor.userId, updatedAt: ctx.clock.now() })
      .where(and(eq(songs.bandId, actor.bandId), eq(songs.id, input.id)))
      .returning();
    if (!row) throw new DomainError('NOT_FOUND', 'Song not found.');
    await recordActivity(db, ctx.clock, actor, {
      verb: 'song.updated',
      entityType: 'song',
      entityId: row.id,
      summary: (name) =>
        `${name} ${url ? 'set' : 'removed'} the ${LINK_NAMES[input.field]} link of ${row.title}`,
    });
    return summarize(row);
  });
}

/**
 * Add the starter songbook to the caller's band (BR-03.12): every song of the list that the band
 * does not have yet, by the same duplicate rule as adding a song by hand, archived songs included.
 * Running it again adds nothing. Admin only. All or nothing: one transaction, one line in the
 * activity log.
 */
export async function addStarterSongbook(
  ctx: SongsCtx,
  list: readonly StarterSong[] = STARTER_SONGS,
): Promise<{ added: number; skipped: number }> {
  const actor = requireActor(ctx.actor, OPS.addStarter.role);
  // The list goes through the same validation as a song typed by a member.
  const inputs = list.map((song) => createSongInputSchema.parse(song));
  const now = ctx.clock.now();
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    // Two admins pressing the button at once must not both add the list.
    await db.execute(sql`select pg_advisory_xact_lock(7203)`);
    const known = await loadSongKeys(db, actor.bandId);
    const fresh: CreateSongInput[] = [];
    for (const input of inputs) {
      if (matchDuplicates(known, input).length > 0) continue;
      fresh.push(input);
      // Also guards against the list repeating itself.
      known.push({ id: '', title: input.title, artist: input.artist ?? null, archivedAt: null });
    }
    if (fresh.length > 0) {
      await db.insert(songs).values(
        fresh.map((input, index) => ({
          bandId: actor.bandId,
          title: input.title,
          artist: input.artist ?? null,
          normalizedTitle: normalizeStored(input.title),
          normalizedArtist: normalizeStored(input.artist ?? ''),
          chordUrl: input.chordUrl ?? null,
          lyricsUrl: input.lyricsUrl ?? null,
          youtubeUrl: input.youtubeUrl ?? null,
          spotifyUrl: input.spotifyUrl ?? null,
          genre: input.genre ?? null,
          tags: input.tags,
          preferredKey: input.preferredKey ?? null,
          durationSeconds: input.duration ?? null,
          notes: input.notes ?? null,
          createdBy: actor.userId,
          // A millisecond apart, so "recently added" lists them in the order of the list.
          createdAt: new Date(now.getTime() - index),
          updatedBy: actor.userId,
          updatedAt: now,
        })),
      );
      await recordActivity(db, ctx.clock, actor, {
        verb: 'song.starter_added',
        entityType: 'band',
        entityId: actor.bandId,
        summary: (name) =>
          `${name} added the starter songbook (${fresh.length} song${fresh.length === 1 ? '' : 's'})`,
      });
    }
    return { added: fresh.length, skipped: inputs.length - fresh.length };
  });
}

async function setArchived(
  ctx: SongsCtx,
  id: string,
  archive: boolean,
  actor: Actor,
): Promise<void> {
  const current = await loadSong(ctx.db, actor.bandId, id);
  if ((current.archivedAt !== null) === archive) return; // already in the requested state
  await ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    await db
      .update(songs)
      .set({
        archivedAt: archive ? ctx.clock.now() : null,
        updatedBy: actor.userId,
        updatedAt: ctx.clock.now(),
      })
      .where(and(eq(songs.bandId, actor.bandId), eq(songs.id, id)));
    await recordActivity(db, ctx.clock, actor, {
      verb: archive ? 'song.archived' : 'song.restored',
      entityType: 'song',
      entityId: id,
      summary: (name) => `${name} ${archive ? 'archived' : 'restored'} ${current.title}`,
    });
  });
}

/** Admin only (BR-03.2). Hidden from default lists; history is kept. */
export async function archiveSong(ctx: SongsCtx, input: { id: string }): Promise<void> {
  await setArchived(ctx, input.id, true, requireActor(ctx.actor, OPS.archive.role));
}

export async function restoreSong(ctx: SongsCtx, input: { id: string }): Promise<void> {
  await setArchived(ctx, input.id, false, requireActor(ctx.actor, OPS.restore.role));
}

// ---- Queries ---------------------------------------------------------------------------------

export async function getSong(ctx: SongsCtx, input: { id: string }): Promise<SongDetail> {
  const actor = requireActor(ctx.actor, OPS.get.role);
  const row = await loadSong(ctx.db, actor.bandId, input.id);
  const [names, withSheet] = await Promise.all([
    getUserSummaries(ctx.db, [row.createdBy, row.updatedBy]),
    songIdsWithSheets(ctx.db, actor.bandId, [row.id]),
  ]);
  return {
    ...summarize(row),
    hasSheet: withSheet.has(row.id),
    chordUrl: row.chordUrl,
    lyricsUrl: row.lyricsUrl,
    youtubeUrl: row.youtubeUrl,
    spotifyUrl: row.spotifyUrl,
    durationSeconds: row.durationSeconds,
    notes: row.notes,
    externalSource: row.externalSource,
    externalId: row.externalId,
    createdByName: names.get(row.createdBy)?.name ?? 'Unknown',
    updatedByName: names.get(row.updatedBy)?.name ?? 'Unknown',
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt,
    ...(await loadSongHistory(ctx.db, actor.bandId, row.id)),
  };
}

export interface SongList {
  items: SongListItem[];
  page: number;
  hasNext: boolean;
}

/**
 * Songbook search and filters (BR-03.5, BR-03.6). Text matching is case- and accent-insensitive
 * substring matching on the normalised title and artist; every word of the query must match.
 * Play-history filters and sorts come from the derived stats (FR-09, BR-03.5): "never played" and
 * "not played in N days" add up; sorts are most played and least recently played (never first).
 */
export async function listSongs(ctx: SongsCtx, input: ListSongsInput): Promise<SongList> {
  const actor = requireActor(ctx.actor, OPS.list.role);
  const conditions: SQL[] = [eq(songs.bandId, actor.bandId)];
  if (input.archivedOnly) conditions.push(isNotNull(songs.archivedAt));
  else if (!input.includeArchived) conditions.push(isNull(songs.archivedAt));
  if (input.genre) conditions.push(sql`lower(${songs.genre}) = lower(${input.genre})`);
  if (input.tag) conditions.push(sql`${songs.tags} @> ARRAY[${input.tag}]::text[]`);
  for (const word of normalizeStored(input.q).split(' ').filter(Boolean)) {
    conditions.push(
      sql`(${songs.normalizedTitle} || ' ' || ${songs.normalizedArtist}) like ${`%${escapeLike(word)}%`}`,
    );
  }
  const playCondition = playFilterCondition(
    { neverPlayed: input.neverPlayed, notPlayedDays: input.notPlayedDays },
    ctx.clock.now(),
  );
  if (playCondition) conditions.push(playCondition);
  const byTitle = [asc(songs.normalizedTitle), asc(songs.normalizedArtist), asc(songs.id)];
  const order =
    input.sort === 'title'
      ? byTitle
      : input.sort === 'most_played'
        ? [sql`${playExpressions.timesPlayed} desc`, ...byTitle]
        : input.sort === 'least_recent'
          ? [sql`${playExpressions.lastPlayedAt} asc nulls first`, ...byTitle]
          : [desc(songs.createdAt), asc(songs.id)];

  const rows = await ctx.db
    .select({
      song: songs,
      timesPlayed: playExpressions.timesPlayed,
      lastPlayedAt: playExpressions.lastPlayedAt,
      lastKey: playExpressions.lastKey,
    })
    .from(songs)
    .where(and(...conditions))
    .orderBy(...order)
    .limit(input.pageSize + 1)
    .offset((input.page - 1) * input.pageSize);
  const shown = rows.slice(0, input.pageSize);
  const withSheet = await songIdsWithSheets(
    ctx.db,
    actor.bandId,
    shown.map((r) => r.song.id),
  );
  return {
    items: shown.map((r) => ({
      ...summarize(r.song),
      hasSheet: withSheet.has(r.song.id),
      chordUrl: r.song.chordUrl,
      lyricsUrl: r.song.lyricsUrl,
      youtubeUrl: r.song.youtubeUrl,
      spotifyUrl: r.song.spotifyUrl,
      timesPlayed: r.timesPlayed,
      lastPlayedAt: r.lastPlayedAt ? new Date(r.lastPlayedAt) : null,
      lastKey: r.lastKey,
    })),
    page: input.page,
    hasNext: rows.length > input.pageSize,
  };
}

export interface SongFacets {
  genres: string[];
  tags: string[];
}

/** Distinct genres and tags of non-archived songs, for the filter menus. */
export async function listFacets(ctx: SongsCtx): Promise<SongFacets> {
  const actor = requireActor(ctx.actor, OPS.facets.role);
  const where = and(eq(songs.bandId, actor.bandId), isNull(songs.archivedAt));
  const [genreRows, tagRows] = await Promise.all([
    ctx.db
      .selectDistinct({ genre: sql<string>`lower(${songs.genre})` })
      .from(songs)
      .where(and(where, sql`${songs.genre} is not null`)),
    ctx.db
      .selectDistinct({ tag: sql<string>`unnest(${songs.tags})` })
      .from(songs)
      .where(where),
  ]);
  return {
    genres: genreRows.map((r) => r.genre).sort(),
    tags: tagRows.map((r) => r.tag).sort(),
  };
}

// ---- Read helper for other features ----------------------------------------------------------

/** What a setlist row shows about a song. */
export interface SongBrief {
  id: string;
  title: string;
  artist: string | null;
  preferredKey: string | null;
  chordUrl: string | null;
  lyricsUrl: string | null;
  youtubeUrl: string | null;
  spotifyUrl: string | null;
  /** Length in seconds; `null` = not known (BR-03.13). */
  durationSeconds: number | null;
  /** The song has a chord sheet typed in the app (FR-18). */
  hasSheet: boolean;
  archived: boolean;
}

/**
 * Songs of one band by id, in two queries (songs, which of them have a sheet). A helper for other features' read models (the caller
 * has already authorised the request); ids from another band simply come back missing.
 */
export async function getSongBriefs(
  db: Db,
  bandId: string,
  ids: string[],
): Promise<Map<string, SongBrief>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const [rows, withSheet] = await Promise.all([
    db
      .select()
      .from(songs)
      .where(and(eq(songs.bandId, bandId), inArray(songs.id, unique))),
    songIdsWithSheets(db, bandId, unique),
  ]);
  return new Map(
    rows.map((row) => [
      row.id,
      {
        id: row.id,
        title: row.title,
        artist: row.artist,
        preferredKey: row.preferredKey,
        chordUrl: row.chordUrl,
        lyricsUrl: row.lyricsUrl,
        youtubeUrl: row.youtubeUrl,
        spotifyUrl: row.spotifyUrl,
        durationSeconds: row.durationSeconds,
        hasSheet: withSheet.has(row.id),
        archived: row.archivedAt !== null,
      },
    ]),
  );
}
