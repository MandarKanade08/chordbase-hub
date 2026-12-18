import { and, asc, count, eq, gt, inArray, sql } from 'drizzle-orm';
import { LIMITS } from '@/config/app';
import { getSongBriefs, type SongBrief } from '@/features/songs';
import { requireActor, type Actor } from '@/lib/authz';
import type { Clock } from '@/lib/clock';
import type { Db } from '@/lib/db/types';
import { defineOperation } from '@/lib/operations';
import { DomainError } from '@/lib/result';
import { playlistItems, playlists, type PlaylistRow } from './schema';
import type {
  AddPlaylistSongInput,
  CreatePlaylistInput,
  ListPlaylistsInput,
  RenamePlaylistInput,
  ReorderPlaylistInput,
  SetPlaylistItemNoteInput,
} from './validation';

// Personal playlists (FR-19, ADR-0024). Two rules run through this whole file:
//
// 1. A playlist belongs to the member who made it. Every query filters by `owner_id` = the caller,
//    so someone else's playlist (an admin's view included) is simply "not found": the answer never
//    says whether it exists.
// 2. Nothing here is written to the activity log, which belongs to the whole band, and nothing
//    here is read by the play statistics, which come from event setlists alone.
//
// Every change locks the playlist row first, so two tabs of the same member take turns and
// positions stay 1..n (the approach of ADR-0014).

export interface PlaylistsCtx {
  db: Db;
  clock: Clock;
  actor: Actor | null;
}

export const OPS = {
  list: defineOperation({ name: 'playlists.list', role: 'member', fr: 'FR-19' }),
  get: defineOperation({ name: 'playlists.get', role: 'member', fr: 'FR-19' }),
  create: defineOperation({ name: 'playlists.create', role: 'member', fr: 'FR-19' }),
  rename: defineOperation({ name: 'playlists.rename', role: 'member', fr: 'FR-19' }),
  delete: defineOperation({ name: 'playlists.delete', role: 'member', fr: 'FR-19' }),
  addSong: defineOperation({ name: 'playlists.addSong', role: 'member', fr: 'FR-19' }),
  removeSong: defineOperation({ name: 'playlists.removeSong', role: 'member', fr: 'FR-19' }),
  setNote: defineOperation({ name: 'playlists.setNote', role: 'member', fr: 'FR-19' }),
  reorder: defineOperation({ name: 'playlists.reorder', role: 'member', fr: 'FR-19' }),
} as const;

const NOT_FOUND = 'Playlist not found.';
const ITEM_NOT_FOUND = 'That song is no longer in the playlist.';

/** The caller's own playlist: band and owner both have to match. */
const ownedBy = (actor: Actor, id: string) =>
  and(
    eq(playlists.bandId, actor.bandId),
    eq(playlists.ownerId, actor.userId),
    eq(playlists.id, id),
  );

async function lockPlaylist(db: Db, actor: Actor, id: string): Promise<PlaylistRow> {
  const [row] = await db.select().from(playlists).where(ownedBy(actor, id)).for('update');
  if (!row) throw new DomainError('NOT_FOUND', NOT_FOUND);
  return row;
}

async function touch(db: Db, playlistId: string, now: Date): Promise<void> {
  await db.update(playlists).set({ updatedAt: now }).where(eq(playlists.id, playlistId));
}

/**
 * Which playlist an entry is in, if that playlist is the caller's. Only says which row to lock:
 * the entry is read again once the lock is held.
 */
async function playlistOfItem(db: Db, actor: Actor, itemId: string): Promise<string> {
  const [row] = await db
    .select({ playlistId: playlistItems.playlistId })
    .from(playlistItems)
    .innerJoin(
      playlists,
      and(eq(playlists.bandId, playlistItems.bandId), eq(playlists.id, playlistItems.playlistId)),
    )
    .where(
      and(
        eq(playlistItems.bandId, actor.bandId),
        eq(playlistItems.id, itemId),
        eq(playlists.ownerId, actor.userId),
      ),
    );
  if (!row) throw new DomainError('NOT_FOUND', ITEM_NOT_FOUND);
  return row.playlistId;
}

async function loadItem(db: Db, playlistId: string, itemId: string) {
  const [row] = await db
    .select()
    .from(playlistItems)
    .where(and(eq(playlistItems.playlistId, playlistId), eq(playlistItems.id, itemId)));
  if (!row) throw new DomainError('NOT_FOUND', ITEM_NOT_FOUND);
  return row;
}

// ---- Queries ---------------------------------------------------------------------------------

export interface PlaylistSummary {
  id: string;
  name: string;
  songCount: number;
  /** Only meaningful when the list was asked about a song: this playlist holds it. */
  hasSong: boolean;
}

/** The caller's own playlists, by name. Never anyone else's. */
export async function listPlaylists(
  ctx: PlaylistsCtx,
  input: ListPlaylistsInput = {},
): Promise<PlaylistSummary[]> {
  const actor = requireActor(ctx.actor, OPS.list.role);
  const rows = await ctx.db
    .select({ id: playlists.id, name: playlists.name })
    .from(playlists)
    .where(and(eq(playlists.bandId, actor.bandId), eq(playlists.ownerId, actor.userId)));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [counts, holding] = await Promise.all([
    ctx.db
      .select({ playlistId: playlistItems.playlistId, n: count() })
      .from(playlistItems)
      .where(and(eq(playlistItems.bandId, actor.bandId), inArray(playlistItems.playlistId, ids)))
      .groupBy(playlistItems.playlistId),
    input.songId
      ? ctx.db
          .select({ playlistId: playlistItems.playlistId })
          .from(playlistItems)
          .where(
            and(
              eq(playlistItems.bandId, actor.bandId),
              inArray(playlistItems.playlistId, ids),
              eq(playlistItems.songId, input.songId),
            ),
          )
      : [],
  ]);
  const countOf = new Map(counts.map((c) => [c.playlistId, Number(c.n)]));
  const withSong = new Set(holding.map((h) => h.playlistId));
  return rows
    .map((r) => ({
      id: r.id,
      name: r.name,
      songCount: countOf.get(r.id) ?? 0,
      hasSong: withSong.has(r.id),
    }))
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.id.localeCompare(b.id),
    );
}

export interface PlaylistItemView {
  id: string;
  position: number;
  note: string | null;
  song: SongBrief;
}

export interface PlaylistDetail {
  id: string;
  name: string;
  items: PlaylistItemView[];
}

/** One of the caller's playlists with its songs in order. `NOT_FOUND` for anyone else's. */
export async function getPlaylist(
  ctx: PlaylistsCtx,
  input: { id: string },
): Promise<PlaylistDetail> {
  const actor = requireActor(ctx.actor, OPS.get.role);
  const [row] = await ctx.db.select().from(playlists).where(ownedBy(actor, input.id));
  if (!row) throw new DomainError('NOT_FOUND', NOT_FOUND);
  const items = await ctx.db
    .select()
    .from(playlistItems)
    .where(and(eq(playlistItems.bandId, actor.bandId), eq(playlistItems.playlistId, row.id)))
    .orderBy(asc(playlistItems.position));
  const briefs = await getSongBriefs(
    ctx.db,
    actor.bandId,
    items.map((i) => i.songId),
  );
  return {
    id: row.id,
    name: row.name,
    items: items.flatMap((item) => {
      const song = briefs.get(item.songId);
      return song ? [{ id: item.id, position: item.position, note: item.note, song }] : [];
    }),
  };
}

// ---- Commands --------------------------------------------------------------------------------

export async function createPlaylist(
  ctx: PlaylistsCtx,
  input: CreatePlaylistInput,
): Promise<{ id: string; name: string }> {
  const actor = requireActor(ctx.actor, OPS.create.role);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    // The member's own row is the lock for "how many playlists do I have": two tabs creating at
    // the same moment take turns, so the limit holds. Plain SQL, because the members table
    // belongs to another feature (ADR-0007), as `songs/plays.ts` does for setlists.
    await db.execute(
      sql`select 1 from band_members where band_id = ${actor.bandId} and user_id = ${actor.userId} for update`,
    );
    const [existing] = await db
      .select({ n: count() })
      .from(playlists)
      .where(and(eq(playlists.bandId, actor.bandId), eq(playlists.ownerId, actor.userId)));
    if (Number(existing?.n ?? 0) >= LIMITS.maxPlaylistsPerMember) {
      throw new DomainError(
        'CONFLICT',
        `You already have ${LIMITS.maxPlaylistsPerMember} playlists, the most one member can have. Delete one first.`,
      );
    }
    const now = ctx.clock.now();
    const [row] = await db
      .insert(playlists)
      .values({
        bandId: actor.bandId,
        ownerId: actor.userId,
        name: input.name,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    if (!row) throw new Error('playlist was not created');
    return { id: row.id, name: row.name };
  });
}

export async function renamePlaylist(
  ctx: PlaylistsCtx,
  input: RenamePlaylistInput,
): Promise<{ id: string; name: string }> {
  const actor = requireActor(ctx.actor, OPS.rename.role);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const playlist = await lockPlaylist(db, actor, input.id);
    await db
      .update(playlists)
      .set({ name: input.name, updatedAt: ctx.clock.now() })
      .where(eq(playlists.id, playlist.id));
    return { id: playlist.id, name: input.name };
  });
}

/**
 * Really deletes the playlist and its entries (BR-19.6). A playlist carries no history and
 * belongs to one person, so there is nothing to archive (unlike songs and events, ADR-0012).
 * The songs themselves are untouched.
 */
export async function deletePlaylist(ctx: PlaylistsCtx, input: { id: string }): Promise<void> {
  const actor = requireActor(ctx.actor, OPS.delete.role);
  await ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const playlist = await lockPlaylist(db, actor, input.id);
    // The entries go with it: the composite foreign key cascades.
    await db.delete(playlists).where(eq(playlists.id, playlist.id));
  });
}

export interface AddedPlaylistSong {
  playlistId: string;
  playlistName: string;
  songId: string;
  /** The song was already there: nothing was added (BR-19.4). */
  alreadyInPlaylist: boolean;
}

/** Add a Songbook song at the end of the caller's playlist. Adding it twice changes nothing. */
export async function addPlaylistSong(
  ctx: PlaylistsCtx,
  input: AddPlaylistSongInput,
): Promise<AddedPlaylistSong> {
  const actor = requireActor(ctx.actor, OPS.addSong.role);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const playlist = await lockPlaylist(db, actor, input.playlistId);
    const song = (await getSongBriefs(db, actor.bandId, [input.songId])).get(input.songId);
    if (!song) throw new DomainError('NOT_FOUND', 'Song not found.');
    const existing = await db
      .select({ songId: playlistItems.songId })
      .from(playlistItems)
      .where(eq(playlistItems.playlistId, playlist.id));
    const result = { playlistId: playlist.id, playlistName: playlist.name, songId: song.id };
    if (existing.some((e) => e.songId === song.id)) {
      return { ...result, alreadyInPlaylist: true };
    }
    if (song.archived) {
      throw new DomainError('CONFLICT', 'This song is archived. Ask an admin to restore it first.');
    }
    if (existing.length >= LIMITS.maxPlaylistSongs) {
      throw new DomainError(
        'CONFLICT',
        `A playlist holds at most ${LIMITS.maxPlaylistSongs} songs. Remove one first, or start another playlist.`,
      );
    }
    const now = ctx.clock.now();
    await db.insert(playlistItems).values({
      bandId: actor.bandId,
      playlistId: playlist.id,
      songId: song.id,
      // Positions are 1..n without gaps, so the next one is the count plus one.
      position: existing.length + 1,
      createdAt: now,
      updatedAt: now,
    });
    await touch(db, playlist.id, now);
    return { ...result, alreadyInPlaylist: false };
  });
}

/** Take a song out of the caller's playlist; the songs after it move up. */
export async function removePlaylistSong(
  ctx: PlaylistsCtx,
  input: { id: string },
): Promise<{ playlistId: string }> {
  const actor = requireActor(ctx.actor, OPS.removeSong.role);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const playlistId = await playlistOfItem(db, actor, input.id);
    const playlist = await lockPlaylist(db, actor, playlistId);
    const item = await loadItem(db, playlist.id, input.id);
    await db.delete(playlistItems).where(eq(playlistItems.id, item.id));
    // The unique position key is deferred, so the shift is legal mid-transaction.
    await db
      .update(playlistItems)
      .set({ position: sql`${playlistItems.position} - 1` })
      .where(
        and(eq(playlistItems.playlistId, playlist.id), gt(playlistItems.position, item.position)),
      );
    await touch(db, playlist.id, ctx.clock.now());
    return { playlistId: playlist.id };
  });
}

/** Replace the caller's note on one entry (a blank value clears it). */
export async function setPlaylistItemNote(
  ctx: PlaylistsCtx,
  input: SetPlaylistItemNoteInput,
): Promise<{ playlistId: string }> {
  const actor = requireActor(ctx.actor, OPS.setNote.role);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const playlistId = await playlistOfItem(db, actor, input.id);
    const playlist = await lockPlaylist(db, actor, playlistId);
    const item = await loadItem(db, playlist.id, input.id);
    const now = ctx.clock.now();
    await db
      .update(playlistItems)
      .set({ note: input.note ?? null, updatedAt: now })
      .where(eq(playlistItems.id, item.id));
    await touch(db, playlist.id, now);
    return { playlistId: playlist.id };
  });
}

/**
 * Rewrite the order from a complete list of entry ids. The list must be exactly the playlist's
 * current entries; otherwise the caller's view is stale and gets `CONFLICT` to refresh.
 */
export async function reorderPlaylist(
  ctx: PlaylistsCtx,
  input: ReorderPlaylistInput,
): Promise<{ id: string; position: number }[]> {
  const actor = requireActor(ctx.actor, OPS.reorder.role);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const playlist = await lockPlaylist(db, actor, input.playlistId);
    const current = await db
      .select({ id: playlistItems.id })
      .from(playlistItems)
      .where(eq(playlistItems.playlistId, playlist.id))
      .orderBy(asc(playlistItems.position));
    const wanted = input.orderedItemIds;
    const known = new Set(current.map((c) => c.id));
    const same =
      wanted.length === current.length &&
      new Set(wanted).size === wanted.length &&
      wanted.every((id) => known.has(id));
    if (!same) {
      throw new DomainError('CONFLICT', 'The playlist changed. It has been refreshed; try again.');
    }
    if (wanted.some((id, index) => current[index]?.id !== id)) {
      const now = ctx.clock.now();
      for (const [index, id] of wanted.entries()) {
        // Only the entries that moved: one step up or down is two rows, however long the list.
        if (current[index]?.id === id) continue;
        await db
          .update(playlistItems)
          .set({ position: index + 1, updatedAt: now })
          .where(and(eq(playlistItems.playlistId, playlist.id), eq(playlistItems.id, id)));
      }
      await touch(db, playlist.id, now);
    }
    return wanted.map((id, index) => ({ id, position: index + 1 }));
  });
}
