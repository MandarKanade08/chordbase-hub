import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listActivity } from '@/features/activity/service';
import { ACTIVITY_AREAS, listActivityInputSchema } from '@/features/activity/validation';
import { createEvent } from '@/features/events/service';
import { addSetlistItem, castVote } from '@/features/events/setlist';
import { createEventInputSchema } from '@/features/events/validation';
import { updateBandSettings } from '@/features/members/service';
import { createPlaylist } from '@/features/playlists/service';
import { createSong } from '@/features/songs/service';
import { createSongInputSchema } from '@/features/songs/validation';
import { activityEvents } from '@/lib/activity/schema';
import type { Actor } from '@/lib/authz';
import { exportCsv } from '@/lib/backup/export';
import { addOtherBand, createWorld, type World } from './members';

// The activity page (FR-13, ADR-0027): the log that has been written since the first release,
// read by admins. These tests fill a band's log through the real services, a second apart, and
// read it back.

let w: World;
let member: Actor;
let otherBand: Actor;
let songId: string;
let eventId: string;

beforeAll(async () => {
  w = await createWorld();
  member = await w.addMember('bo@example.com', 'Bo'); // logs "member.joined"
  const tick = () => w.clock.advance(1000);
  tick();
  songId = (await createSong(w.ctx(member), createSongInputSchema.parse({ title: 'Logged Song' })))
    .id;
  tick();
  const event = await createEvent(
    w.ctx(member),
    createEventInputSchema.parse({ name: 'Logged Jam', startsAt: '2026-03-01T19:00' }),
  );
  eventId = event.id;
  tick();
  const item = await addSetlistItem(w.ctx(member), { eventId, songId });
  tick();
  await castVote(w.ctx(w.admin), { setlistItemId: item.id, value: 'interested' });
  tick();
  await updateBandSettings(w.ctx(w.admin), {
    name: 'The Testers',
    timeZone: 'UTC',
    memberLimit: 9,
  });
  tick();
  await exportCsv(w.ctx(w.admin), 'songs');
  tick();
  // Never logged (ADR-0024): a member's playlist is nobody else's business.
  await createPlaylist(w.ctx(member), { name: 'Private practice' });

  otherBand = await addOtherBand(w);
  await createSong(w.ctx(otherBand), createSongInputSchema.parse({ title: 'Another band’s song' }));
});
afterAll(async () => {
  await w.close();
});

const list = (actor: Actor | null, filters: Record<string, unknown> = {}) =>
  listActivity(w.ctx(actor), listActivityInputSchema.parse(filters));

describe('listing the activity log (FR-13)', () => {
  it('shows an admin every change of the band, newest first, as it was written', async () => {
    const result = await list(w.admin);
    expect(result.items.map((entry) => entry.verb)).toEqual([
      'export.downloaded',
      'band.updated',
      'vote.cast',
      'setlist.item_added',
      'event.created',
      'song.added',
      'member.joined',
    ]);
    expect(result.items.map((entry) => entry.summary)).toEqual([
      'Ada Admin downloaded the Songbook (CSV)',
      expect.stringContaining('Ada Admin'),
      'Ada Admin voted interested in Logged Song for Logged Jam',
      'Bo added Logged Song to Logged Jam',
      'Bo created Logged Jam',
      'Bo added Logged Song',
      expect.stringContaining('Bo'),
    ]);
    expect(result).toMatchObject({ page: 1, hasNext: false });
    // Entries about a song or an event say which, so the page can link to it.
    const added = result.items.find((entry) => entry.verb === 'song.added');
    expect(added).toMatchObject({ entityType: 'song', entityId: songId });
    const created = result.items.find((entry) => entry.verb === 'event.created');
    expect(created).toMatchObject({ entityType: 'event', entityId: eventId });
    expect(added?.at.getTime()).toBeLessThan(created?.at.getTime() ?? 0);
  });

  it('is for admins only', async () => {
    await expect(list(member)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(list(null)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('never shows another band’s activity, nor anything about a personal playlist', async () => {
    const mine = JSON.stringify((await list(w.admin)).items);
    expect(mine).not.toContain('Another band');
    expect(mine).not.toContain('Private practice');
    const theirs = await list(otherBand);
    expect(theirs.items.map((entry) => entry.summary)).toEqual([
      'Olga Other added Another band’s song',
    ]);
  });

  it('narrows to one kind of change', async () => {
    const verbsOf = async (area: string) =>
      (await list(w.admin, { area })).items.map((entry) => entry.verb);
    expect(await verbsOf('songs')).toEqual(['song.added']);
    expect(await verbsOf('events')).toEqual(['setlist.item_added', 'event.created']);
    expect(await verbsOf('votes')).toEqual(['vote.cast']);
    expect(await verbsOf('members')).toEqual(['member.joined']);
    expect(await verbsOf('settings')).toEqual(['export.downloaded', 'band.updated']);
    // Every entry belongs to exactly one area.
    const all = await verbsOf('all');
    const split = (
      await Promise.all(ACTIVITY_AREAS.filter((a) => a !== 'all').map((a) => verbsOf(a)))
    ).flat();
    expect(split.sort()).toEqual([...all].sort());
  });

  it('pages through the log without repeating or skipping an entry', async () => {
    const all = (await list(w.admin)).items.map((entry) => entry.id);
    const seen: string[] = [];
    for (let page = 1; page <= 10; page += 1) {
      const result = await list(w.admin, { page, pageSize: 3 });
      seen.push(...result.items.map((entry) => entry.id));
      expect(result.hasNext).toBe(page * 3 < all.length);
      if (!result.hasNext) break;
    }
    expect(seen).toEqual(all);
    expect((await list(w.admin, { page: 99 })).items).toEqual([]);
  });

  it('keeps one order for entries written at the same instant', async () => {
    // One action can write several rows with one timestamp; the clock here does not move.
    for (const title of ['Same instant A', 'Same instant B', 'Same instant C']) {
      await createSong(w.ctx(w.admin), createSongInputSchema.parse({ title }));
    }
    const first = (await list(w.admin, { area: 'songs' })).items.map((entry) => entry.id);
    const again = (await list(w.admin, { area: 'songs' })).items.map((entry) => entry.id);
    expect(again).toEqual(first);
    const paged = [
      ...(await list(w.admin, { area: 'songs', pageSize: 2, page: 1 })).items,
      ...(await list(w.admin, { area: 'songs', pageSize: 2, page: 2 })).items,
    ].map((entry) => entry.id);
    expect(paged).toEqual(first);
  });

  it('only reads: looking at the log writes nothing to it', async () => {
    const count = async () =>
      (await w.db.select().from(activityEvents).where(eq(activityEvents.bandId, w.band))).length;
    const before = await count();
    await list(w.admin);
    await list(w.admin, { area: 'settings', page: 2 });
    expect(await count()).toBe(before);
  });

  it('reads its filters leniently, like the other lists', () => {
    expect(listActivityInputSchema.parse({})).toEqual({ area: 'all', page: 1, pageSize: 50 });
    expect(
      listActivityInputSchema.parse({ area: "x'; drop table", page: '-3', pageSize: '9999' }),
    ).toEqual({ area: 'all', page: 1, pageSize: 50 });
    expect(listActivityInputSchema.parse({ area: 'votes', page: '2' })).toMatchObject({
      area: 'votes',
      page: 2,
    });
  });
});
