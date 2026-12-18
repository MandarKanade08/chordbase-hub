import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LIMITS } from '@/config/app';
import { createEvent } from '@/features/events/service';
import { addSetlistItem } from '@/features/events/setlist';
import { createEventInputSchema } from '@/features/events/validation';
import { resolveActor, setActive } from '@/features/members/service';
import { songs } from '@/features/songs/schema';
import { archiveSong, createSong, getSong, listSongs } from '@/features/songs/service';
import { createSongInputSchema, listSongsInputSchema } from '@/features/songs/validation';
import { activityEvents } from '@/lib/activity/schema';
import type { Actor } from '@/lib/authz';
import { DomainError } from '@/lib/result';
import { addOtherBand, createWorld, type World } from './members';
import { playlistPlace, playlistPlayHref } from '@/features/playlists/play';
import { playlistItems, playlists } from '@/features/playlists/schema';
import {
  addPlaylistSong,
  createPlaylist,
  deletePlaylist,
  getPlaylist,
  listPlaylists,
  removePlaylistSong,
  renamePlaylist,
  reorderPlaylist,
  setPlaylistItemNote,
} from '@/features/playlists/service';
import {
  createPlaylistInputSchema,
  reorderPlaylistInputSchema,
  setPlaylistItemNoteInputSchema,
} from '@/features/playlists/validation';

// Personal playlists (FR-19, ADR-0024): the rules, and above all that a playlist is its owner's
// alone, whoever else asks.

let w: World;
let owner: Actor;
let mate: Actor;
let outsider: Actor;

beforeAll(async () => {
  w = await createWorld();
  owner = await w.addMember('olive@example.com', 'Olive');
  mate = await w.addMember('matt@example.com', 'Matt');
  outsider = await addOtherBand(w);
});
afterAll(async () => {
  await w.close();
});

async function rejects(run: Promise<unknown>, code: string): Promise<void> {
  await expect(run).rejects.toSatisfy(
    (error: unknown) => error instanceof DomainError && error.code === code,
  );
}

let counter = 0;
const song = async (title = `Playlist song ${++counter}`, by: Actor = owner) =>
  createSong(w.ctx(by), createSongInputSchema.parse({ title }));
const make = (by: Actor, name: string) => createPlaylist(w.ctx(by), { name });
const titles = async (by: Actor, id: string) =>
  (await getPlaylist(w.ctx(by), { id })).items.map((i) => [i.position, i.song.title]);

describe('whose playlist it is (BR-19.1, BR-19.2)', () => {
  it('lists only the caller’s own playlists, by name', async () => {
    await make(owner, 'warm-up');
    await make(owner, 'Practice');
    await make(mate, 'Matt’s list');
    expect((await listPlaylists(w.ctx(owner))).map((p) => p.name)).toEqual(['Practice', 'warm-up']);
    expect((await listPlaylists(w.ctx(mate))).map((p) => p.name)).toEqual(['Matt’s list']);
    // An admin is a member like any other here.
    expect(await listPlaylists(w.ctx(w.admin))).toEqual([]);
    expect(await listPlaylists(w.ctx(outsider))).toEqual([]);
  });

  it('answers "not found" to everyone but the owner, for every operation', async () => {
    const list = await make(owner, 'Private');
    const s = await song();
    await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: s.id });
    const [item] = (await getPlaylist(w.ctx(owner), { id: list.id })).items;

    for (const other of [mate, w.admin, outsider]) {
      const ctx = w.ctx(other);
      await rejects(getPlaylist(ctx, { id: list.id }), 'NOT_FOUND');
      await rejects(renamePlaylist(ctx, { id: list.id, name: 'Taken' }), 'NOT_FOUND');
      await rejects(addPlaylistSong(ctx, { playlistId: list.id, songId: s.id }), 'NOT_FOUND');
      await rejects(removePlaylistSong(ctx, { id: item!.id }), 'NOT_FOUND');
      await rejects(setPlaylistItemNote(ctx, { id: item!.id, note: 'mine now' }), 'NOT_FOUND');
      await rejects(
        reorderPlaylist(ctx, { playlistId: list.id, orderedItemIds: [item!.id] }),
        'NOT_FOUND',
      );
      await rejects(deletePlaylist(ctx, { id: list.id }), 'NOT_FOUND');
    }
    const after = await getPlaylist(w.ctx(owner), { id: list.id });
    expect(after.name).toBe('Private');
    expect(after.items).toMatchObject([{ id: item!.id, position: 1, note: null }]);
  });

  it('refuses a visitor who is not signed in', async () => {
    await rejects(listPlaylists(w.ctx(null)), 'UNAUTHENTICATED');
    await rejects(createPlaylist(w.ctx(null), { name: 'Nobody' }), 'UNAUTHENTICATED');
  });

  it('keeps a deactivated member’s playlists for when they come back (BR-19.9)', async () => {
    const leaver = await w.addMember('lee@example.com', 'Lee');
    const list = await make(leaver, 'Lee’s list');
    await setActive(w.ctx(w.admin), { userId: leaver.userId, active: false });
    expect(await resolveActor(w.db, leaver.userId)).toBeNull();
    await rejects(getPlaylist(w.ctx(w.admin), { id: list.id }), 'NOT_FOUND');
    await setActive(w.ctx(w.admin), { userId: leaver.userId, active: true });
    const back = await resolveActor(w.db, leaver.userId);
    expect((await listPlaylists(w.ctx(back))).map((p) => p.name)).toEqual(['Lee’s list']);
  });

  it('writes nothing to the band’s activity log', async () => {
    const before = (await w.db.select().from(activityEvents)).length;
    const list = await make(owner, 'Quiet');
    const s = await song();
    const logged = (await w.db.select().from(activityEvents)).length;
    const second = await song();
    const afterSongs = (await w.db.select().from(activityEvents)).length;
    await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: s.id });
    await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: second.id });
    const [one, two] = (await getPlaylist(w.ctx(owner), { id: list.id })).items;
    await reorderPlaylist(w.ctx(owner), {
      playlistId: list.id,
      orderedItemIds: [two!.id, one!.id],
    });
    await setPlaylistItemNote(w.ctx(owner), { id: one!.id, note: 'mine' });
    await removePlaylistSong(w.ctx(owner), { id: two!.id });
    await renamePlaylist(w.ctx(owner), { id: list.id, name: 'Quieter' });
    await deletePlaylist(w.ctx(owner), { id: list.id });
    expect((await w.db.select().from(activityEvents)).length).toBe(afterSongs);
    // Only adding the songs to the Songbook was logged.
    expect(logged - before).toBe(1);
    expect(afterSongs - logged).toBe(1);
  });
});

describe('songs in a playlist (BR-19.3 to BR-19.5)', () => {
  it('appends songs in order and tells how many each playlist holds', async () => {
    const list = await make(owner, 'Order');
    const [a, b, c] = [await song('Alpha'), await song('Bravo'), await song('Charlie')];
    for (const s of [a, b, c]) {
      await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: s.id });
    }
    expect(await titles(owner, list.id)).toEqual([
      [1, 'Alpha'],
      [2, 'Bravo'],
      [3, 'Charlie'],
    ]);
    const mine = await listPlaylists(w.ctx(owner), { songId: b.id });
    expect(mine.find((p) => p.id === list.id)).toMatchObject({ songCount: 3, hasSong: true });
    expect(mine.filter((p) => p.hasSong)).toHaveLength(1);
  });

  it('holds a song once: adding it again changes nothing', async () => {
    const list = await make(owner, 'Once');
    const s = await song();
    const first = await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: s.id });
    const again = await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: s.id });
    expect(first.alreadyInPlaylist).toBe(false);
    expect(again).toMatchObject({ alreadyInPlaylist: true, playlistName: 'Once' });
    expect(await titles(owner, list.id)).toHaveLength(1);
    // The database refuses it too, whatever the service does.
    await expect(
      w.db
        .insert(playlistItems)
        .values({ bandId: w.band, playlistId: list.id, songId: s.id, position: 2 }),
    ).rejects.toThrow();
  });

  it('takes any song of the band’s Songbook, whoever added it, but no unknown or archived one', async () => {
    const list = await make(owner, 'Sources');
    const theirs = await song('Added by a bandmate', mate);
    await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: theirs.id });

    const archived = await song('Soon archived');
    await archiveSong(w.ctx(w.admin), { id: archived.id });
    await rejects(
      addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: archived.id }),
      'CONFLICT',
    );
    await rejects(
      addPlaylistSong(w.ctx(owner), {
        playlistId: list.id,
        songId: '00000000-0000-0000-0000-000000000000',
      }),
      'NOT_FOUND',
    );
    // A song of another band does not exist as far as this band is concerned.
    const [foreign] = await w.db
      .insert(songs)
      .values({
        bandId: outsider.bandId,
        title: 'Elsewhere',
        normalizedTitle: 'elsewhere',
        createdBy: outsider.userId,
        updatedBy: outsider.userId,
      })
      .returning();
    await rejects(
      addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: foreign!.id }),
      'NOT_FOUND',
    );
    expect(await titles(owner, list.id)).toEqual([[1, 'Added by a bandmate']]);
  });

  it('keeps a song that is archived later, marked as archived', async () => {
    const list = await make(owner, 'Later archived');
    const s = await song('Fading');
    await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: s.id });
    await archiveSong(w.ctx(w.admin), { id: s.id });
    const [item] = (await getPlaylist(w.ctx(owner), { id: list.id })).items;
    expect(item?.song).toMatchObject({ title: 'Fading', archived: true });
  });

  it('removes a song and closes the gap', async () => {
    const list = await make(owner, 'Gap');
    const added = [await song('One'), await song('Two'), await song('Three')];
    for (const s of added) {
      await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: s.id });
    }
    const items = (await getPlaylist(w.ctx(owner), { id: list.id })).items;
    await removePlaylistSong(w.ctx(owner), { id: items[0]!.id });
    expect(await titles(owner, list.id)).toEqual([
      [1, 'Two'],
      [2, 'Three'],
    ]);
    await rejects(removePlaylistSong(w.ctx(owner), { id: items[0]!.id }), 'NOT_FOUND');
    // The song itself is untouched and can be added again.
    await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: added[0]!.id });
    expect(await titles(owner, list.id)).toEqual([
      [1, 'Two'],
      [2, 'Three'],
      [3, 'One'],
    ]);
  });

  it('reorders from a complete list and refuses a stale one', async () => {
    const list = await make(owner, 'Reorder');
    for (const s of [await song('First'), await song('Second'), await song('Third')]) {
      await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: s.id });
    }
    const [a, b, c] = (await getPlaylist(w.ctx(owner), { id: list.id })).items.map((i) => i.id);
    const order = (ids: (string | undefined)[]) =>
      reorderPlaylist(
        w.ctx(owner),
        reorderPlaylistInputSchema.parse({ playlistId: list.id, orderedItemIds: ids }),
      );
    expect(await order([c, a, b])).toEqual([
      { id: c, position: 1 },
      { id: a, position: 2 },
      { id: b, position: 3 },
    ]);
    expect(await titles(owner, list.id)).toEqual([
      [1, 'Third'],
      [2, 'First'],
      [3, 'Second'],
    ]);
    // A single step moves two entries and leaves the third where it was.
    expect(await order([c, b, a])).toEqual([
      { id: c, position: 1 },
      { id: b, position: 2 },
      { id: a, position: 3 },
    ]);
    expect(await titles(owner, list.id)).toEqual([
      [1, 'Third'],
      [2, 'Second'],
      [3, 'First'],
    ]);
    expect(await order([c, a, b])).toHaveLength(3);
    await rejects(order([a, b]), 'CONFLICT');
    await rejects(order([a, a, b]), 'CONFLICT');
    await rejects(order([a, b, '00000000-0000-0000-0000-000000000000']), 'CONFLICT');
    // An entry of another playlist cannot be smuggled in.
    const other = await make(owner, 'Reorder 2');
    const s = await song('Elsewhere too');
    await addPlaylistSong(w.ctx(owner), { playlistId: other.id, songId: s.id });
    const [foreign] = (await getPlaylist(w.ctx(owner), { id: other.id })).items;
    await rejects(order([a, b, foreign!.id]), 'CONFLICT');
    expect(await titles(owner, list.id)).toHaveLength(3);
  });

  it('sets and clears the note on an entry', async () => {
    const list = await make(owner, 'Notes');
    const s = await song();
    await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: s.id });
    const [item] = (await getPlaylist(w.ctx(owner), { id: list.id })).items;
    const note = (value: string) =>
      setPlaylistItemNote(
        w.ctx(owner),
        setPlaylistItemNoteInputSchema.parse({ id: item!.id, note: value }),
      );
    await note('  capo 2, start soft  ');
    expect((await getPlaylist(w.ctx(owner), { id: list.id })).items[0]?.note).toBe(
      'capo 2, start soft',
    );
    await note('   ');
    expect((await getPlaylist(w.ctx(owner), { id: list.id })).items[0]?.note).toBeNull();
    expect(
      setPlaylistItemNoteInputSchema.safeParse({ id: item!.id, note: 'x'.repeat(201) }).success,
    ).toBe(false);
  });
});

describe('creating, renaming and deleting (BR-19.1, BR-19.6)', () => {
  it('checks the name', () => {
    const parse = (name: string) => createPlaylistInputSchema.safeParse({ name });
    expect(parse('  Friday solo  ')).toMatchObject({
      success: true,
      data: { name: 'Friday solo' },
    });
    expect(parse('   ').success).toBe(false);
    expect(parse('x'.repeat(81)).success).toBe(false);
    expect(parse('two\nlines').success).toBe(false);
    expect(parse('x'.repeat(80)).success).toBe(true);
  });

  it('renames, and allows two playlists with the same name', async () => {
    const list = await make(mate, 'Old name');
    await renamePlaylist(w.ctx(mate), { id: list.id, name: 'New name' });
    const twin = await make(mate, 'New name');
    const names = (await listPlaylists(w.ctx(mate))).filter((p) => p.name === 'New name');
    expect(names.map((p) => p.id).sort()).toEqual([list.id, twin.id].sort());
  });

  it('deletes the playlist with its entries and leaves the songs alone', async () => {
    const list = await make(owner, 'Short-lived');
    const s = await song('Survivor');
    await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: s.id });
    await deletePlaylist(w.ctx(owner), { id: list.id });
    await rejects(getPlaylist(w.ctx(owner), { id: list.id }), 'NOT_FOUND');
    expect(
      await w.db.select().from(playlistItems).where(eq(playlistItems.playlistId, list.id)),
    ).toEqual([]);
    expect((await getSong(w.ctx(owner), { id: s.id })).title).toBe('Survivor');
  });

  it(`stops at ${LIMITS.maxPlaylistsPerMember} playlists per member, counted per member`, async () => {
    const hoarder = await w.addMember('hoard@example.com', 'Hoarder');
    await w.db.insert(playlists).values(
      Array.from({ length: LIMITS.maxPlaylistsPerMember - 1 }, (_, i) => ({
        bandId: w.band,
        ownerId: hoarder.userId,
        name: `Filler ${i}`,
      })),
    );
    await make(hoarder, 'The last one');
    await rejects(make(hoarder, 'One too many'), 'CONFLICT');
    // Somebody else's count is their own.
    await expect(make(mate, 'Still fine')).resolves.toBeDefined();
  });

  it(`stops at ${LIMITS.maxPlaylistSongs} songs in one playlist`, async () => {
    const list = await make(owner, 'Full');
    const rows = await w.db
      .insert(songs)
      .values(
        Array.from({ length: LIMITS.maxPlaylistSongs }, (_, i) => ({
          bandId: w.band,
          title: `Bulk ${i}`,
          normalizedTitle: `bulk ${i}`,
          createdBy: owner.userId,
          updatedBy: owner.userId,
        })),
      )
      .returning({ id: songs.id });
    await w.db.insert(playlistItems).values(
      rows.slice(0, LIMITS.maxPlaylistSongs - 1).map((row, i) => ({
        bandId: w.band,
        playlistId: list.id,
        songId: row.id,
        position: i + 1,
      })),
    );
    const last = rows[LIMITS.maxPlaylistSongs - 1]!;
    await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: last.id });
    const extra = await song('One over');
    await rejects(
      addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: extra.id }),
      'CONFLICT',
    );
    // Still allowed to say "it is already there" for a song the full playlist holds.
    expect(
      (await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: last.id }))
        .alreadyInPlaylist,
    ).toBe(true);
  });

  it('is refused by the database when the name is empty or too long', async () => {
    const insert = (name: string) =>
      w.db.insert(playlists).values({ bandId: w.band, ownerId: owner.userId, name });
    await expect(insert('')).rejects.toThrow();
    await expect(insert('x'.repeat(81))).rejects.toThrow();
  });
});

describe('play statistics stay the band’s (BR-19.8)', () => {
  it('does not count anything a playlist holds', async () => {
    const s = await song('Only practised');
    const list = await make(owner, 'Practice only');
    await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: s.id });
    expect((await getSong(w.ctx(owner), { id: s.id })).stats.timesPlayed).toBe(0);
    const row = (
      await listSongs(w.ctx(owner), listSongsInputSchema.parse({ q: 'Only practised' }))
    ).items.find((i) => i.id === s.id);
    expect(row).toMatchObject({ timesPlayed: 0, lastPlayedAt: null });
  });

  it('lets a song be in a playlist and on an event setlist at once', async () => {
    const s = await song('Both places');
    const list = await make(owner, 'Both');
    await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: s.id });
    const event = await createEvent(
      w.ctx(owner),
      createEventInputSchema.parse({ name: 'Jam', type: 'jam', startsAt: '2026-03-01T19:00' }),
    );
    await addSetlistItem(w.ctx(owner), { eventId: event.id, songId: s.id });
    expect(await titles(owner, list.id)).toEqual([[1, 'Both places']]);
  });
});

describe('stepping through a playlist in the play view (BR-19.7)', () => {
  it('knows the place of a song and its neighbours', async () => {
    const list = await make(owner, 'Stepping');
    const [a, b] = [await song('Opener'), await song('Closer')];
    for (const s of [a, b]) {
      await addPlaylistSong(w.ctx(owner), { playlistId: list.id, songId: s.id });
    }
    const detail = await getPlaylist(w.ctx(owner), { id: list.id });
    expect(playlistPlace(detail, a.id)).toMatchObject({
      playlistName: 'Stepping',
      playlistHref: `/playlists/${list.id}`,
      position: 1,
      total: 2,
      previous: null,
      next: { label: 'Closer', href: playlistPlayHref(list.id, b.id) },
    });
    expect(playlistPlace(detail, b.id)).toMatchObject({
      position: 2,
      previous: { label: 'Opener' },
      next: null,
    });
    expect(playlistPlace(detail, list.id)).toBeNull();
  });
});
