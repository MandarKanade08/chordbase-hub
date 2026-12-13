import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createSong,
  createSongInputSchema,
  getSong,
  listSongs,
  listSongsInputSchema,
} from '@/features/songs';
import { activityEvents } from '@/lib/activity/schema';
import type { Actor } from '@/lib/authz';
import { DomainError } from '@/lib/result';
import { addOtherBand, createWorld, type World } from '@/test/members';
import { rowsOf } from '@/test/pglite';
import { createEvent, getEvent, setEventStatus, type EventsCtx } from './service';
import { setlistItemVotes, setlistItems } from './schema';
import {
  addSetlistItem,
  castVote,
  removeSetlistItem,
  reorderSetlist,
  updateSetlistItem,
} from './setlist';
import {
  addSetlistItemInputSchema,
  castVoteInputSchema,
  createEventInputSchema,
  updateSetlistItemInputSchema,
} from './validation';

let w: World;
let member: Actor;
let other: Actor;
let outsider: Actor;

beforeAll(async () => {
  w = await createWorld();
  member = await w.addMember('bo@example.com', 'Bo');
  other = await w.addMember('cy@example.com', 'Cy');
  outsider = await addOtherBand(w);
});
afterAll(async () => {
  await w.close();
});

const ctx = (actor: Actor | null): EventsCtx => ({ db: w.db, clock: w.clock, actor });
const makeEvent = (name = 'Jam') =>
  createEvent(ctx(member), createEventInputSchema.parse({ name, startsAt: '2026-02-06T19:00' }));
const makeSong = (title: string, extra: Record<string, unknown> = {}) =>
  createSong(w.ctx(member), createSongInputSchema.parse({ title, ...extra }));
const add = (actor: Actor, fields: Record<string, unknown>) =>
  addSetlistItem(ctx(actor), addSetlistItemInputSchema.parse(fields));
const order = async (eventId: string) =>
  (await getEvent(ctx(member), { id: eventId })).setlist.map((i) => i.song.title);
const positions = async (eventId: string) =>
  (await getEvent(ctx(member), { id: eventId })).setlist.map((i) => i.position);
const rejects = async (promise: Promise<unknown>, code: string) => {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  expect((error as DomainError).code).toBe(code);
  return error as DomainError;
};

async function setlistOf(titles: string[]) {
  const event = await makeEvent(`Set ${titles.join('')}`);
  const items: { id: string; title: string }[] = [];
  for (const title of titles) {
    const s = await makeSong(`${title} ${event.id.slice(0, 4)}`);
    const item = await add(member, { eventId: event.id, songId: s.id });
    items.push({ id: item.id, title: `${title} ${event.id.slice(0, 4)}` });
  }
  return { event, items };
}

describe('adding songs (US-07.1, BR-07.3, BR-07.5)', () => {
  it('appends in order, with the song’s preferred key as planned key (AC-07.2)', async () => {
    const event = await makeEvent('Add Order');
    const g = await makeSong('In G', { preferredKey: 'G' });
    const plain = await makeSong('No Key');
    const first = await add(member, { eventId: event.id, songId: g.id });
    const second = await add(member, {
      eventId: event.id,
      songId: plain.id,
      plannedKey: 'Bb',
      planNotes: 'slow intro',
    });
    expect([first.position, second.position]).toEqual([1, 2]);
    const detail = await getEvent(ctx(member), { id: event.id });
    expect(detail.setlist.map((i) => [i.plannedKey, i.planNotes])).toEqual([
      ['G', null],
      ['Bb', 'slow intro'],
    ]);
    expect(detail.itemCount).toBe(2);
  });

  it('inserts at a position and renumbers the rest', async () => {
    const { event } = await setlistOf(['A', 'B', 'C']);
    const x = await makeSong('Inserted');
    await add(member, { eventId: event.id, songId: x.id, position: 2 });
    expect((await order(event.id)).map((t) => t.split(' ')[0])).toEqual([
      'A',
      'Inserted',
      'B',
      'C',
    ]);
    expect(await positions(event.id)).toEqual([1, 2, 3, 4]);
    // Beyond the end means "append".
    const y = await makeSong('Last');
    expect((await add(member, { eventId: event.id, songId: y.id, position: 99 })).position).toBe(5);
  });

  it('allows the same song twice and says so (BR-07.1)', async () => {
    const event = await makeEvent('Reprise');
    const s = await makeSong('Reprise Song');
    expect((await add(member, { eventId: event.id, songId: s.id })).alreadyInSetlist).toBe(false);
    expect((await add(member, { eventId: event.id, songId: s.id })).alreadyInSetlist).toBe(true);
    expect(await positions(event.id)).toEqual([1, 2]);
  });

  it('is allowed in planning and completed events, but not cancelled ones', async () => {
    const event = await makeEvent('Statuses');
    const s = await makeSong('Status Song');
    for (const status of ['planning', 'completed'] as const) {
      await setEventStatus(ctx(member), { id: event.id, status });
      await add(member, { eventId: event.id, songId: s.id });
    }
    await setEventStatus(ctx(member), { id: event.id, status: 'cancelled' });
    await rejects(add(member, { eventId: event.id, songId: s.id }), 'CONFLICT');
    expect(await positions(event.id)).toEqual([1, 2]);
  });

  it('refuses unknown, other-band and archived songs, and unknown events', async () => {
    const event = await makeEvent('Refusals');
    const foreign = await createSong(
      w.ctx(outsider),
      createSongInputSchema.parse({ title: 'Foreign' }),
    );
    await rejects(add(member, { eventId: event.id, songId: foreign.id }), 'NOT_FOUND');
    await rejects(
      add(member, { eventId: event.id, songId: '00000000-0000-0000-0000-000000000000' }),
      'NOT_FOUND',
    );
    await rejects(
      add(member, { eventId: '00000000-0000-0000-0000-000000000000', songId: foreign.id }),
      'NOT_FOUND',
    );
    await rejects(add(outsider, { eventId: event.id, songId: foreign.id }), 'NOT_FOUND');

    const old = await makeSong('Old One');
    await w.db.execute(sql`update songs set archived_at = now() where id = ${old.id}`);
    await rejects(add(member, { eventId: event.id, songId: old.id }), 'CONFLICT');
    await rejects(
      addSetlistItem(
        ctx(null),
        addSetlistItemInputSchema.parse({ eventId: event.id, songId: old.id }),
      ),
      'UNAUTHENTICATED',
    );
  });

  it('needs exactly one of an existing song or a new one', () => {
    const id = crypto.randomUUID();
    expect(addSetlistItemInputSchema.safeParse({ eventId: id }).success).toBe(false);
    expect(
      addSetlistItemInputSchema.safeParse({ eventId: id, songId: id, newSong: { title: 'x' } })
        .success,
    ).toBe(false);
    expect(
      addSetlistItemInputSchema.safeParse({ eventId: id, newSong: { title: 'x' } }).success,
    ).toBe(true);
    expect(
      addSetlistItemInputSchema.safeParse({ eventId: id, songId: id, plannedKey: 'H' }).success,
    ).toBe(false);
  });

  it('logs the addition (FR-13)', async () => {
    const event = await makeEvent('Log Event');
    const s = await makeSong('Log Song');
    const item = await add(member, { eventId: event.id, songId: s.id });
    const rows = await w.db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.entityId, item.id));
    expect(rows.map((r) => r.summary)).toEqual(['Bo added Log Song to Log Event']);
  });
});

describe('adding a new song together with the item (AC-07.6)', () => {
  it('creates one song (with its external id) and one item in one go', async () => {
    const event = await makeEvent('New Song Event');
    const item = await add(member, {
      eventId: event.id,
      newSong: {
        title: 'Brand New',
        artist: 'Someone',
        externalSource: 'musicbrainz',
        externalId: 'rec-9',
        preferredKey: 'D',
      },
    });
    const song = await getSong(w.ctx(member), { id: item.songId });
    expect(song).toMatchObject({
      title: 'Brand New',
      externalSource: 'musicbrainz',
      externalId: 'rec-9',
    });
    const [view] = (await getEvent(ctx(member), { id: event.id })).setlist;
    expect(view).toMatchObject({ plannedKey: 'D', song: { title: 'Brand New' } });
  });

  it('applies the duplicate guard and creates neither song nor item when it stops the add', async () => {
    const event = await makeEvent('Dup Event');
    await makeSong('Perfect', { artist: 'Ed Sheeran' });
    const songsBefore = (
      await listSongs(
        w.ctx(member),
        listSongsInputSchema.parse({ pageSize: 100, includeArchived: true }),
      )
    ).items.length;
    const error = await rejects(
      add(member, {
        eventId: event.id,
        newSong: { title: 'perfect (live)', artist: 'ed sheeran' },
      }),
      'CONFLICT',
    );
    expect((error.details as { matches: unknown[] }).matches).toHaveLength(1);
    expect(await positions(event.id)).toEqual([]);
    const songsAfter = (
      await listSongs(
        w.ctx(member),
        listSongsInputSchema.parse({ pageSize: 100, includeArchived: true }),
      )
    ).items.length;
    expect(songsAfter).toBe(songsBefore);

    const forced = await add(member, {
      eventId: event.id,
      newSong: { title: 'perfect (live)', artist: 'ed sheeran', confirmNotDuplicate: 'true' },
    });
    expect(forced.position).toBe(1);
  });

  it('rolls the song back when the item cannot be added', async () => {
    const event = await makeEvent('Cancelled Event');
    await setEventStatus(ctx(member), { id: event.id, status: 'cancelled' });
    await rejects(
      add(member, { eventId: event.id, newSong: { title: 'Rolled Back Song' } }),
      'CONFLICT',
    );
    const rows = rowsOf<{ n: number }>(
      await w.db.execute(sql`select count(*)::int n from songs where title = 'Rolled Back Song'`),
    );
    expect(rows[0]?.n).toBe(0);
  });
});

describe('planned key and notes (US-07.3)', () => {
  it('replaces them, and a blank value clears them', async () => {
    const { items } = await setlistOf(['K']);
    const id = items[0]!.id;
    await updateSetlistItem(
      ctx(other),
      updateSetlistItemInputSchema.parse({ id, plannedKey: 'Em', planNotes: 'capo 2' }),
    );
    let row = (await w.db.select().from(setlistItems).where(eq(setlistItems.id, id)))[0];
    expect([row?.plannedKey, row?.planNotes, row?.updatedBy]).toEqual([
      'Em',
      'capo 2',
      other.userId,
    ]);
    await updateSetlistItem(
      ctx(member),
      updateSetlistItemInputSchema.parse({ id, plannedKey: '', planNotes: '' }),
    );
    row = (await w.db.select().from(setlistItems).where(eq(setlistItems.id, id)))[0];
    expect([row?.plannedKey, row?.planNotes]).toEqual([null, null]);
  });

  it('rejects invalid keys and is limited to the band', async () => {
    const { items } = await setlistOf(['V']);
    expect(
      updateSetlistItemInputSchema.safeParse({ id: items[0]!.id, plannedKey: 'H#' }).success,
    ).toBe(false);
    expect(
      updateSetlistItemInputSchema.safeParse({ id: items[0]!.id, planNotes: 'n'.repeat(2001) })
        .success,
    ).toBe(false);
    await rejects(
      updateSetlistItem(ctx(outsider), updateSetlistItemInputSchema.parse({ id: items[0]!.id })),
      'NOT_FOUND',
    );
  });
});

describe('reordering (US-07.2, ADR-0014, AC-07.1, AC-07.4)', () => {
  it('moves C to the front: [A,B,C] → [C,A,B] with positions 1,2,3', async () => {
    const { event, items } = await setlistOf(['A', 'B', 'C']);
    const [a, b, c] = items;
    const result = await reorderSetlist(ctx(member), {
      eventId: event.id,
      orderedItemIds: [c!.id, a!.id, b!.id],
    });
    expect(result.map((r) => r.position)).toEqual([1, 2, 3]);
    expect((await order(event.id)).map((t) => t.split(' ')[0])).toEqual(['C', 'A', 'B']);
    expect(await positions(event.id)).toEqual([1, 2, 3]);
  });

  it('does nothing when the order is unchanged', async () => {
    const { event, items } = await setlistOf(['A', 'B']);
    const before = (
      await w.db.select().from(setlistItems).where(eq(setlistItems.eventId, event.id))
    ).map((r) => r.updatedAt.getTime());
    w.clock.advance(5000);
    await reorderSetlist(ctx(member), {
      eventId: event.id,
      orderedItemIds: items.map((i) => i.id),
    });
    const after = (
      await w.db.select().from(setlistItems).where(eq(setlistItems.eventId, event.id))
    ).map((r) => r.updatedAt.getTime());
    expect(after).toEqual(before);
  });

  it('refuses a stale or malformed list with CONFLICT and leaves the order alone', async () => {
    const { event, items } = await setlistOf(['A', 'B', 'C']);
    const ids = items.map((i) => i.id);
    for (const bad of [
      ids.slice(0, 2),
      [...ids, ids[0]!],
      [ids[0]!, ids[0]!, ids[1]!],
      [...ids.slice(0, 2), '00000000-0000-0000-0000-000000000000'],
    ]) {
      await rejects(
        reorderSetlist(ctx(member), { eventId: event.id, orderedItemIds: bad }),
        'CONFLICT',
      );
    }
    expect((await order(event.id)).map((t) => t.split(' ')[0])).toEqual(['A', 'B', 'C']);
  });

  it('leaves a valid contiguous order when two members reorder at the same time', async () => {
    const { event, items } = await setlistOf(['A', 'B', 'C', 'D']);
    const ids = items.map((i) => i.id);
    const results = await Promise.allSettled([
      reorderSetlist(ctx(member), { eventId: event.id, orderedItemIds: [...ids].reverse() }),
      reorderSetlist(ctx(other), {
        eventId: event.id,
        orderedItemIds: [ids[1]!, ids[0]!, ids[3]!, ids[2]!],
      }),
    ]);
    expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
    expect(await positions(event.id)).toEqual([1, 2, 3, 4]);
    expect(
      new Set((await getEvent(ctx(member), { id: event.id })).setlist.map((i) => i.id)).size,
    ).toBe(4);
  });

  it('is limited to the band', async () => {
    const { event, items } = await setlistOf(['A']);
    await rejects(
      reorderSetlist(ctx(outsider), { eventId: event.id, orderedItemIds: [items[0]!.id] }),
      'NOT_FOUND',
    );
  });

  it('is enforced by the database: duplicate positions are rejected at commit', async () => {
    const { event } = await setlistOf(['A', 'B']);
    await expect(
      w.db.transaction(async (tx) => {
        await tx.execute(sql`update setlist_items set position = 1 where event_id = ${event.id}`);
      }),
    ).rejects.toThrow();
  });
});

describe('removing (BR-07.6, AC-07.3, AC-07.5)', () => {
  it('deletes a planned item, closes the gap and logs it', async () => {
    const { event, items } = await setlistOf(['A', 'B', 'C']);
    await removeSetlistItem(ctx(member), { id: items[1]!.id });
    expect((await order(event.id)).map((t) => t.split(' ')[0])).toEqual(['A', 'C']);
    expect(await positions(event.id)).toEqual([1, 2]);
    const rows = await w.db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.entityId, items[1]!.id));
    expect(rows.some((r) => r.verb === 'setlist.item_removed')).toBe(true);
  });

  it('refuses to remove an item that was played or skipped', async () => {
    const { items } = await setlistOf(['A', 'B']);
    await w.db.execute(
      sql`update setlist_items set status = 'played', recorded_by = ${member.userId} where id = ${items[0]!.id}`,
    );
    await w.db.execute(sql`update setlist_items set status = 'skipped' where id = ${items[1]!.id}`);
    await rejects(removeSetlistItem(ctx(member), { id: items[0]!.id }), 'CONFLICT');
    await rejects(removeSetlistItem(ctx(member), { id: items[1]!.id }), 'CONFLICT');
  });

  it('keeps the song and the other events intact', async () => {
    const one = await makeEvent('Keep One');
    const two = await makeEvent('Keep Two');
    const s = await makeSong('Shared Song');
    const a = await add(member, { eventId: one.id, songId: s.id });
    await add(member, { eventId: two.id, songId: s.id });
    await removeSetlistItem(ctx(member), { id: a.id });
    expect(await order(one.id)).toEqual([]);
    expect(await order(two.id)).toEqual(['Shared Song']);
    expect((await getSong(w.ctx(member), { id: s.id })).title).toBe('Shared Song');
  });

  it('is limited to the band', async () => {
    const { items } = await setlistOf(['A']);
    await rejects(removeSetlistItem(ctx(outsider), { id: items[0]!.id }), 'NOT_FOUND');
  });
});

describe('votes (FR-04, ADR-0016)', () => {
  async function voteSetup() {
    const { event, items } = await setlistOf(['V']);
    return { event, itemId: items[0]!.id };
  }
  const votesOf = async (eventId: string) =>
    (await getEvent(ctx(member), { id: eventId })).setlist[0]!.votes;

  it('shows each active member’s vote and the counts (AC-04.1)', async () => {
    const { event, itemId } = await voteSetup();
    const three = await w.addMember('dee@example.com', 'Dee');
    await castVote(ctx(member), { setlistItemId: itemId, value: 'interested' });
    await castVote(ctx(other), { setlistItemId: itemId, value: 'interested' });
    await castVote(ctx(three), { setlistItemId: itemId, value: 'not_interested' });
    const votes = await votesOf(event.id);
    const active = votes.members.length;
    expect(votes).toMatchObject({
      interested: 2,
      notInterested: 1,
      notVoted: active - 3,
      open: true,
      mine: 'interested',
    });
    expect(votes.members.find((m) => m.name === 'Dee')?.value).toBe('not_interested');
    expect(votes.members.find((m) => m.name === 'Ada Admin')?.value).toBeNull();
  });

  it('keeps one vote per member: changing replaces, clearing removes (AC-04.2)', async () => {
    const { itemId } = await voteSetup();
    await castVote(ctx(member), { setlistItemId: itemId, value: 'interested' });
    await castVote(ctx(member), { setlistItemId: itemId, value: 'not_interested' });
    const count = async () =>
      rowsOf<{ n: number; v: string }>(
        await w.db.execute(
          sql`select count(*)::int n, max(value::text) v from setlist_item_votes where setlist_item_id = ${itemId} and user_id = ${member.userId}`,
        ),
      )[0];
    expect(await count()).toEqual({ n: 1, v: 'not_interested' });
    expect(await castVote(ctx(member), { setlistItemId: itemId, value: null })).toEqual({
      value: null,
    });
    expect((await count())?.n).toBe(0);
    await castVote(ctx(member), { setlistItemId: itemId, value: null }); // clearing nothing is fine
  });

  it('changes nothing else: status, order and song are untouched (AC-04.3)', async () => {
    const { event, itemId } = await voteSetup();
    const before = await getEvent(ctx(member), { id: event.id });
    for (const actor of [member, other, w.admin])
      await castVote(ctx(actor), { setlistItemId: itemId, value: 'interested' });
    const after = await getEvent(ctx(member), { id: event.id });
    expect(after.setlist[0]).toMatchObject({
      position: 1,
      status: 'planned',
      song: before.setlist[0]!.song,
    });
    expect(after.itemCount).toBe(before.itemCount);
    expect(after.status).toBe(before.status);
  });

  it('is closed for completed or cancelled events and for played or skipped items, but votes stay visible (AC-04.4)', async () => {
    const { event, itemId } = await voteSetup();
    await castVote(ctx(member), { setlistItemId: itemId, value: 'interested' });

    await setEventStatus(ctx(member), { id: event.id, status: 'completed' });
    await rejects(
      castVote(ctx(member), { setlistItemId: itemId, value: 'not_interested' }),
      'CONFLICT',
    );
    await rejects(castVote(ctx(member), { setlistItemId: itemId, value: null }), 'CONFLICT');
    let votes = await votesOf(event.id);
    expect(votes).toMatchObject({ open: false, interested: 1, mine: 'interested' });

    await setEventStatus(ctx(member), { id: event.id, status: 'planning' });
    await w.db.execute(sql`update setlist_items set status = 'skipped' where id = ${itemId}`);
    await rejects(castVote(ctx(other), { setlistItemId: itemId, value: 'interested' }), 'CONFLICT');
    votes = await votesOf(event.id);
    expect(votes.open).toBe(false);
  });

  it('only ever changes the caller’s own vote (AC-04.5)', async () => {
    const { event, itemId } = await voteSetup();
    expect(
      Object.keys(
        castVoteInputSchema.parse({
          setlistItemId: itemId,
          value: 'interested',
          userId: 'someone-else',
        }),
      ),
    ).toEqual(['setlistItemId', 'value']);
    await castVote(ctx(member), { setlistItemId: itemId, value: 'interested' });
    await castVote(ctx(other), { setlistItemId: itemId, value: 'not_interested' });
    const votes = await votesOf(event.id);
    expect(votes.members.find((m) => m.name === 'Bo')?.value).toBe('interested');
    expect(votes.members.find((m) => m.name === 'Cy')?.value).toBe('not_interested');
  });

  it('removes votes together with a removed item (AC-04.6)', async () => {
    const { itemId } = await voteSetup();
    await castVote(ctx(member), { setlistItemId: itemId, value: 'interested' });
    await castVote(ctx(other), { setlistItemId: itemId, value: 'interested' });
    await removeSetlistItem(ctx(member), { id: itemId });
    expect(
      await w.db.select().from(setlistItemVotes).where(eq(setlistItemVotes.setlistItemId, itemId)),
    ).toEqual([]);
  });

  it('keeps votes of the same song in two events independent (BR-04.1)', async () => {
    const one = await makeEvent('Indep One');
    const two = await makeEvent('Indep Two');
    const s = await makeSong('Indep Song');
    const a = await add(member, { eventId: one.id, songId: s.id });
    const b = await add(member, { eventId: two.id, songId: s.id });
    await castVote(ctx(member), { setlistItemId: a.id, value: 'interested' });
    expect((await votesOf(one.id)).mine).toBe('interested');
    expect((await votesOf(two.id)).mine).toBeNull();
    await castVote(ctx(member), { setlistItemId: b.id, value: 'not_interested' });
    expect((await votesOf(one.id)).mine).toBe('interested');
  });

  it('neither shows nor counts votes of deactivated members (BR-04.5)', async () => {
    const { event, itemId } = await voteSetup();
    const leaver = await w.addMember('leaver@example.com', 'Leaver');
    await castVote(ctx(leaver), { setlistItemId: itemId, value: 'interested' });
    expect((await votesOf(event.id)).interested).toBe(1);
    await w.db.execute(
      sql`update band_members set active = false where user_id = ${leaver.userId}`,
    );
    const votes = await votesOf(event.id);
    expect(votes.interested).toBe(0);
    expect(votes.members.some((m) => m.name === 'Leaver')).toBe(false);
    expect(
      (await w.db.select().from(setlistItemVotes).where(eq(setlistItemVotes.userId, leaver.userId)))
        .length,
    ).toBe(1);
  });

  it('refuses unknown items and items of another band, and parses form values', async () => {
    const { itemId } = await voteSetup();
    await rejects(
      castVote(ctx(outsider), { setlistItemId: itemId, value: 'interested' }),
      'NOT_FOUND',
    );
    await rejects(
      castVote(ctx(member), {
        setlistItemId: '00000000-0000-0000-0000-000000000000',
        value: 'interested',
      }),
      'NOT_FOUND',
    );
    await rejects(
      castVote(ctx(null), { setlistItemId: itemId, value: 'interested' }),
      'UNAUTHENTICATED',
    );
    expect(castVoteInputSchema.parse({ setlistItemId: itemId, value: 'clear' }).value).toBeNull();
    expect(castVoteInputSchema.parse({ setlistItemId: itemId, value: '' }).value).toBeNull();
    expect(castVoteInputSchema.safeParse({ setlistItemId: itemId, value: 'maybe' }).success).toBe(
      false,
    );
  });
});
