import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { recordPerformance } from '@/features/events/performance';
import { createEvent, getEvent } from '@/features/events/service';
import { addSetlistItem, castVote } from '@/features/events/setlist';
import { createEventInputSchema } from '@/features/events/validation';
import {
  addPlaylistSong,
  createPlaylist,
  getPlaylist,
  setPlaylistItemNote,
} from '@/features/playlists/service';
import { archiveSong, createSong } from '@/features/songs/service';
import { createSongInputSchema } from '@/features/songs/validation';
import { activityEvents } from '@/lib/activity/schema';
import type { Actor } from '@/lib/authz';
import { DomainError } from '@/lib/result';
import { addOtherBand, createWorld, type World } from './members';
import { rowsOf } from './pglite';

// A new event whose setlist starts as a copy (BR-06.6). Here, and not beside the events service,
// because it reaches into songs and playlists as well.

let w: World;
let member: Actor;
let otherBand: Actor;

beforeAll(async () => {
  w = await createWorld();
  member = await w.addMember('bo@example.com', 'Bo');
  otherBand = await addOtherBand(w);
});
afterAll(async () => {
  await w.close();
});

const ctx = (actor: Actor | null) => ({ db: w.db, clock: w.clock, actor });
const input = (fields: Record<string, unknown>) =>
  createEventInputSchema.parse({ name: 'Friday Jam', startsAt: '2026-02-06T19:00', ...fields });
const make = (actor: Actor, fields: Record<string, unknown> = {}) =>
  createEvent(ctx(actor), input(fields));
const song = (actor: Actor, title: string, extra: Record<string, unknown> = {}) =>
  createSong(w.ctx(actor), createSongInputSchema.parse({ title, ...extra }));
const rejects = async (promise: Promise<unknown>, code: string) => {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  expect((error as DomainError).code).toBe(code);
  return error as DomainError;
};

describe('starting a setlist from another list (BR-06.6)', () => {
  const titles = async (actor: Actor, eventId: string) =>
    (await getEvent(ctx(actor), { id: eventId })).setlist.map((item) => [
      item.position,
      item.song.title,
      item.plannedKey,
      item.planNotes,
      item.status,
    ]);

  it('copies an earlier event’s songs with their order, keys and notes, and nothing else', async () => {
    const a = await song(member, 'Copy A', { preferredKey: 'G' });
    const b = await song(member, 'Copy B');
    const c = await song(member, 'Copy C', { preferredKey: 'D' });
    const gone = await song(w.admin, 'Copy Archived');
    const first = await make(member, { name: 'Original night' });
    const one = await addSetlistItem(ctx(member), {
      eventId: first.id,
      songId: a.id,
      plannedKey: 'A',
      planNotes: 'start soft',
    });
    await addSetlistItem(ctx(member), { eventId: first.id, songId: b.id });
    const three = await addSetlistItem(ctx(member), { eventId: first.id, songId: c.id });
    await addSetlistItem(ctx(member), { eventId: first.id, songId: gone.id });
    // A reprise is part of a setlist and comes along.
    await addSetlistItem(ctx(member), { eventId: first.id, songId: a.id });
    await castVote(ctx(member), { setlistItemId: one.id, value: 'interested' });
    // Played in another key than planned: the copy takes the key that was played.
    await recordPerformance(ctx(member), { id: three.id, status: 'played', actualKey: 'E' });
    await archiveSong(w.ctx(w.admin), { id: gone.id });

    const before = (await w.db.select().from(activityEvents)).length;
    const second = await make(w.admin, {
      name: 'Encore night',
      copyFrom: `event:${first.id}`,
    });
    expect(await titles(member, second.id)).toEqual([
      [1, 'Copy A', 'A', 'start soft', 'planned'],
      [2, 'Copy B', null, null, 'planned'],
      [3, 'Copy C', 'E', null, 'planned'],
      [4, 'Copy A', 'G', null, 'planned'],
    ]);
    // No votes, no performances: those belong to the original.
    const copy = await getEvent(ctx(member), { id: second.id });
    expect(copy.setlist.every((item) => item.votes.interested === 0)).toBe(true);
    expect(copy.setlist.every((item) => item.actualKey === null && !item.isUnplanned)).toBe(true);
    // The original is untouched.
    expect((await getEvent(ctx(member), { id: first.id })).setlist).toHaveLength(5);
    // One line in the activity log, naming where the songs came from.
    const logged = (await w.db.select().from(activityEvents)).slice(before);
    expect(logged.map((row) => row.summary)).toEqual([
      'Ada Admin created Encore night with the setlist of Original night (4 songs)',
    ]);
  });

  it('copies one of the caller’s own playlists, without its name or notes reaching the band', async () => {
    const a = await song(member, 'List A', { preferredKey: 'C' });
    const b = await song(member, 'List B');
    const mine = await createPlaylist(w.ctx(member), { name: 'Secret practice list' });
    await addPlaylistSong(w.ctx(member), { playlistId: mine.id, songId: b.id });
    await addPlaylistSong(w.ctx(member), { playlistId: mine.id, songId: a.id });
    const [entry] = (await getPlaylist(w.ctx(member), { id: mine.id })).items;
    await setPlaylistItemNote(w.ctx(member), { id: entry!.id, note: 'my private note' });

    const before = (await w.db.select().from(activityEvents)).length;
    const event = await make(member, { name: 'From my list', copyFrom: `playlist:${mine.id}` });
    expect(await titles(w.admin, event.id)).toEqual([
      [1, 'List B', null, null, 'planned'],
      [2, 'List A', 'C', null, 'planned'],
    ]);
    const logged = (await w.db.select().from(activityEvents)).slice(before);
    expect(logged.map((row) => row.summary)).toEqual(['Bo created From my list with 2 songs']);
    expect(JSON.stringify(logged)).not.toMatch(/Secret practice|private note/);
    // The playlist itself is as it was.
    expect((await getPlaylist(w.ctx(member), { id: mine.id })).items).toHaveLength(2);
  });

  it('answers the same for somebody else’s playlist as for one that does not exist', async () => {
    const theirs = await createPlaylist(w.ctx(w.admin), { name: 'Ada’s own' });
    const count = async () =>
      rowsOf<{ n: string }>(await w.db.execute(sql`select count(*)::text as n from events`))[0]?.n;
    const before = await count();
    const messages = [];
    for (const id of [theirs.id, '00000000-0000-4000-8000-000000000000']) {
      const error = await rejects(
        make(member, { name: 'Should not exist', copyFrom: `playlist:${id}` }),
        'VALIDATION',
      );
      expect(error.fieldErrors?.copyFrom).toBeDefined();
      messages.push(error.message);
    }
    expect(new Set(messages).size).toBe(1);
    // Nothing was created: the event and its songs are one transaction.
    expect(await count()).toBe(before);
  });

  it('cannot start from another band’s event, or from an event that is gone', async () => {
    const foreign = await make(otherBand, { name: 'Their night' });
    for (const id of [foreign.id, '00000000-0000-4000-8000-000000000000']) {
      await rejects(make(member, { name: 'Nope', copyFrom: `event:${id}` }), 'VALIDATION');
    }
  });

  it('starts empty from an empty list, and reads the choice only as the form posts it', async () => {
    const empty = await make(member, { name: 'Nothing planned' });
    const before = (await w.db.select().from(activityEvents)).length;
    const next = await make(member, { name: 'Still nothing', copyFrom: `event:${empty.id}` });
    expect((await getEvent(ctx(member), { id: next.id })).setlist).toEqual([]);
    expect((await w.db.select().from(activityEvents)).slice(before).map((r) => r.summary)).toEqual([
      'Bo created Still nothing',
    ]);

    expect(input({ copyFrom: '' }).copyFrom).toBeUndefined();
    expect(input({}).copyFrom).toBeUndefined();
    expect(input({ copyFrom: `event:${empty.id}` }).copyFrom).toEqual({
      kind: 'event',
      id: empty.id,
    });
    for (const bad of [
      'event',
      'event:123',
      `song:${empty.id}`,
      `event:${empty.id}:x`,
      'x'.repeat(80),
    ]) {
      expect(
        createEventInputSchema.safeParse({ name: 'x', startsAt: '2026-02-06T19:00', copyFrom: bad })
          .success,
        bad,
      ).toBe(false);
    }
  });
});
