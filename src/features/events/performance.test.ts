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
import { addUnplannedPerformance, recordPerformance } from './performance';
import { setlistItems } from './schema';
import { createEvent, getEvent, setEventStatus, type EventsCtx } from './service';
import { addSetlistItem, removeSetlistItem } from './setlist';
import {
  addUnplannedPerformanceInputSchema,
  createEventInputSchema,
  recordPerformanceInputSchema,
} from './validation';

let w: World;
let member: Actor;
let outsider: Actor;

beforeAll(async () => {
  w = await createWorld();
  member = await w.addMember('bo@example.com', 'Bo');
  outsider = await addOtherBand(w);
});
afterAll(async () => {
  await w.close();
});

const ctx = (actor: Actor | null): EventsCtx => ({ db: w.db, clock: w.clock, actor });
const makeEvent = (name: string, startsAt: string) =>
  createEvent(ctx(member), createEventInputSchema.parse({ name, startsAt }));
const makeSong = (title: string, extra: Record<string, unknown> = {}) =>
  createSong(w.ctx(member), createSongInputSchema.parse({ title, ...extra }));
const record = (actor: Actor, fields: Record<string, unknown>) =>
  recordPerformance(ctx(actor), recordPerformanceInputSchema.parse(fields));
const plan = (eventId: string, songId: string, plannedKey?: string) =>
  addSetlistItem(ctx(member), { eventId, songId, plannedKey });
const song = async (id: string) => getSong(w.ctx(member), { id });
const rejects = async (promise: Promise<unknown>, code: string) => {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  expect((error as DomainError).code).toBe(code);
};

describe('recording a performance (US-08.1, US-08.2)', () => {
  it('keeps the planned key and stores the actual one separately (AC-08.1)', async () => {
    const event = await makeEvent('Rec One', '2026-09-05T19:00');
    const s = await makeSong('Rec Song');
    const item = await plan(event.id, s.id, 'F#m');
    const row = await record(member, {
      id: item.id,
      status: 'played',
      actualKey: 'Em',
      performanceNotes: 'faster',
    });
    expect(row).toMatchObject({
      status: 'played',
      plannedKey: 'F#m',
      actualKey: 'Em',
      performanceNotes: 'faster',
      recordedBy: member.userId,
    });
    expect(row.recordedAt).toBeInstanceOf(Date);
    expect((await song(s.id)).stats).toMatchObject({ lastKey: 'Em', timesPlayed: 1 });
  });

  it('defaults the actual key to the planned key (BR-08.1)', async () => {
    const event = await makeEvent('Rec Default', '2026-09-06T19:00');
    const s = await makeSong('Default Key Song');
    const item = await plan(event.id, s.id, 'D');
    expect((await record(member, { id: item.id, status: 'played' })).actualKey).toBe('D');
  });

  it('skipping stores who did it but no key; planned clears the record', async () => {
    const event = await makeEvent('Rec Skip', '2026-09-07T19:00');
    const s = await makeSong('Skip Song');
    const item = await plan(event.id, s.id, 'C');
    const skipped = await record(member, {
      id: item.id,
      status: 'skipped',
      actualKey: 'G',
      performanceNotes: 'ran out of time',
    });
    expect(skipped).toMatchObject({
      status: 'skipped',
      actualKey: null,
      performanceNotes: 'ran out of time',
      recordedBy: member.userId,
    });
    const reset = await record(member, { id: item.id, status: 'planned', performanceNotes: 'x' });
    expect(reset).toMatchObject({
      status: 'planned',
      actualKey: null,
      performanceNotes: null,
      recordedBy: null,
      recordedAt: null,
    });
  });

  it('validates the key and note length', () => {
    const id = crypto.randomUUID();
    expect(
      recordPerformanceInputSchema.safeParse({ id, status: 'played', actualKey: 'H' }).success,
    ).toBe(false);
    expect(recordPerformanceInputSchema.safeParse({ id, status: 'done' }).success).toBe(false);
    expect(
      recordPerformanceInputSchema.safeParse({
        id,
        status: 'played',
        performanceNotes: 'n'.repeat(2001),
      }).success,
    ).toBe(false);
    expect(
      recordPerformanceInputSchema.parse({ id, status: 'played', actualKey: '' }).actualKey,
    ).toBeUndefined();
  });

  it('corrects played to skipped and the song’s count drops (AC-08.3, BR-08.4)', async () => {
    const event = await makeEvent('Rec Correct', '2026-09-08T19:00');
    const s = await makeSong('Correct Song');
    const item = await plan(event.id, s.id, 'A');
    await record(member, { id: item.id, status: 'played' });
    expect((await song(s.id)).stats.timesPlayed).toBe(1);
    await record(member, { id: item.id, status: 'skipped' });
    expect((await song(s.id)).stats).toMatchObject({ timesPlayed: 0, lastPlayedAt: null });
  });

  it('editing one performance leaves the same song in other events alone (AC-08.4, BR-08.6)', async () => {
    const one = await makeEvent('Iso One', '2026-09-09T19:00');
    const two = await makeEvent('Iso Two', '2026-09-10T19:00');
    const s = await makeSong('Isolated Song');
    const a = await plan(one.id, s.id, 'G');
    const b = await plan(two.id, s.id, 'G');
    await record(member, { id: a.id, status: 'played', performanceNotes: 'first' });
    await record(member, { id: b.id, status: 'played', performanceNotes: 'second' });
    await record(member, {
      id: a.id,
      status: 'played',
      actualKey: 'A',
      performanceNotes: 'edited',
    });
    const rows = await w.db.select().from(setlistItems).where(eq(setlistItems.songId, s.id));
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(a.id)).toMatchObject({ actualKey: 'A', performanceNotes: 'edited' });
    expect(byId.get(b.id)).toMatchObject({ actualKey: 'G', performanceNotes: 'second' });
  });

  it('works in planning and completed events but not cancelled or archived ones', async () => {
    const event = await makeEvent('Rec States', '2026-09-11T19:00');
    const s = await makeSong('States Song');
    const item = await plan(event.id, s.id);
    for (const status of ['planning', 'completed'] as const) {
      await setEventStatus(ctx(member), { id: event.id, status });
      await record(member, { id: item.id, status: 'played' });
    }
    await setEventStatus(ctx(member), { id: event.id, status: 'cancelled' });
    await rejects(record(member, { id: item.id, status: 'skipped' }), 'CONFLICT');
    await w.db.execute(
      sql`update events set status = 'completed', archived_at = now() where id = ${event.id}`,
    );
    await rejects(record(member, { id: item.id, status: 'skipped' }), 'CONFLICT');
  });

  it('logs changes and is limited to the band', async () => {
    const event = await makeEvent('Rec Log', '2026-09-12T19:00');
    const s = await makeSong('Log Song');
    const item = await plan(event.id, s.id);
    await record(member, { id: item.id, status: 'played' });
    await record(member, { id: item.id, status: 'played', performanceNotes: 'tighter' });
    const rows = await w.db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.entityId, item.id));
    expect(rows.map((r) => r.summary)).toEqual([
      'Bo added Log Song to Rec Log',
      'Bo marked Log Song as played at Rec Log',
      'Bo updated the record of Log Song at Rec Log',
    ]);
    await rejects(record(outsider, { id: item.id, status: 'played' }), 'NOT_FOUND');
    await rejects(record(member, { id: crypto.randomUUID(), status: 'played' }), 'NOT_FOUND');
    await rejects(
      recordPerformance(
        ctx(null),
        recordPerformanceInputSchema.parse({ id: item.id, status: 'played' }),
      ),
      'UNAUTHENTICATED',
    );
  });

  it('a played song cannot be removed but can be skipped (AC-07.3)', async () => {
    const event = await makeEvent('Rec Remove', '2026-09-13T19:00');
    const s = await makeSong('Remove Song');
    const item = await plan(event.id, s.id);
    await record(member, { id: item.id, status: 'played' });
    await rejects(removeSetlistItem(ctx(member), { id: item.id }), 'CONFLICT');
    expect((await record(member, { id: item.id, status: 'skipped' })).status).toBe('skipped');
  });
});

describe('songs that were not planned (US-08.3, AC-08.2)', () => {
  it('adds an existing song at the end, played and flagged', async () => {
    const event = await makeEvent('Impromptu', '2026-09-14T19:00');
    const planned = await makeSong('Planned One');
    const extra = await makeSong('Extra One', { preferredKey: 'E' });
    await plan(event.id, planned.id);
    const added = await addUnplannedPerformance(
      ctx(member),
      addUnplannedPerformanceInputSchema.parse({
        eventId: event.id,
        songId: extra.id,
        performanceNotes: 'requested',
      }),
    );
    expect(added.position).toBe(2);
    const [, item] = (await getEvent(ctx(member), { id: event.id })).setlist;
    expect(item).toMatchObject({
      isUnplanned: true,
      status: 'played',
      plannedKey: null,
      actualKey: 'E',
      performanceNotes: 'requested',
    });
    const [row] = await w.db.select().from(setlistItems).where(eq(setlistItems.id, added.id));
    expect(row?.recordedBy).toBe(member.userId);
    expect((await song(extra.id)).stats.timesPlayed).toBe(1);
  });

  it('can create the song on the spot, with the duplicate guard', async () => {
    const event = await makeEvent('Impromptu New', '2026-09-15T19:00');
    await makeSong('Wagon Wheel');
    await rejects(
      addUnplannedPerformance(
        ctx(member),
        addUnplannedPerformanceInputSchema.parse({
          eventId: event.id,
          newSong: { title: 'wagon wheel' },
        }),
      ),
      'CONFLICT',
    );
    const added = await addUnplannedPerformance(
      ctx(member),
      addUnplannedPerformanceInputSchema.parse({
        eventId: event.id,
        newSong: { title: 'Brand New Jam', preferredKey: 'D' },
        actualKey: 'E',
      }),
    );
    expect((await song(added.songId)).plays[0]).toMatchObject({
      actualKey: 'E',
      unplanned: true,
    });
    await setEventStatus(ctx(member), { id: event.id, status: 'cancelled' });
    await rejects(
      addUnplannedPerformance(
        ctx(member),
        addUnplannedPerformanceInputSchema.parse({ eventId: event.id, songId: added.songId }),
      ),
      'CONFLICT',
    );
  });

  it('needs exactly one of a song or a new song', () => {
    const eventId = crypto.randomUUID();
    expect(addUnplannedPerformanceInputSchema.safeParse({ eventId }).success).toBe(false);
  });
});

describe('song history and stats (FR-09)', () => {
  async function playSong(title: string, plays: [string, string][]) {
    const s = await makeSong(title);
    for (const [date, key] of plays) {
      const event = await makeEvent(`${title} ${date}`, `${date}T19:00`);
      const item = await plan(event.id, s.id, key);
      await record(member, { id: item.id, status: 'played' });
    }
    return s;
  }

  it('derives the numbers and the newest-first history (AC-09.1)', async () => {
    const s = await playSong('History Song', [
      ['2026-09-05', 'G'],
      ['2026-10-12', 'A'],
      ['2026-11-21', 'G'],
    ]);
    const detail = await song(s.id);
    expect(detail.stats).toMatchObject({
      timesPlayed: 3,
      eventsPlayed: 3,
      lastKey: 'G',
      keys: ['G', 'A'],
      longestGapDays: 40,
    });
    expect(detail.plays.map((p) => [p.eventName, p.actualKey])).toEqual([
      ['History Song 2026-11-21', 'G'],
      ['History Song 2026-10-12', 'A'],
      ['History Song 2026-09-05', 'G'],
    ]);
  });

  it('shows a never-played song as having no history (AC-09.2)', async () => {
    const s = await makeSong('Never Song');
    expect((await song(s.id)).stats).toMatchObject({
      timesPlayed: 0,
      lastPlayedAt: null,
      longestGapDays: null,
    });
    expect((await song(s.id)).plays).toEqual([]);
  });

  it('excludes cancelled events (BR-09.2) from stats and from "played before"', async () => {
    const s = await makeSong('Cancelled Plays');
    const done = await makeEvent('CP Done', '2026-08-01T19:00');
    const cancelled = await makeEvent('CP Cancelled', '2026-08-02T19:00');
    const now = await makeEvent('CP Now', '2026-12-30T19:00');
    for (const event of [done, cancelled]) {
      const item = await plan(event.id, s.id);
      await record(member, { id: item.id, status: 'played' });
    }
    await plan(now.id, s.id);
    await setEventStatus(ctx(member), { id: cancelled.id, status: 'cancelled' });
    expect((await song(s.id)).stats.timesPlayed).toBe(1);
    const [view] = (await getEvent(ctx(member), { id: now.id })).setlist;
    expect(view?.playedBefore?.count).toBe(1);
  });

  it('follows a changed event date (BR-06.4)', async () => {
    const s = await makeSong('Moved Song');
    const event = await makeEvent('Moved Event', '2026-05-01T19:00');
    const item = await plan(event.id, s.id);
    await record(member, { id: item.id, status: 'played' });
    await w.db.execute(
      sql`update events set starts_at = '2026-06-01T19:00:00Z' where id = ${event.id}`,
    );
    expect((await song(s.id)).stats.lastPlayedAt?.toISOString()).toBe('2026-06-01T19:00:00.000Z');
  });
});

describe('Songbook play filters and sorts (BR-03.5, AC-03.5, BR-09.4)', () => {
  const list = async (fields: Record<string, unknown>) =>
    (await listSongs(w.ctx(member), listSongsInputSchema.parse({ pageSize: 100, ...fields })))
      .items;

  let recent: string;
  let old: string;
  let never: string;

  beforeAll(async () => {
    // "Today" for the clock is fixed: see createWorld's START. Plays are placed relative to it.
    const day = (offset: number) =>
      new Date(w.clock.now().getTime() - offset * 86_400_000).toISOString().slice(0, 16);
    const mk = async (title: string, offsets: number[]) => {
      const s = await makeSong(title);
      for (const offset of offsets) {
        const event = await makeEvent(`${title} @${offset}`, day(offset));
        const item = await plan(event.id, s.id, 'C');
        await record(member, { id: item.id, status: 'played' });
      }
      return s.id;
    };
    recent = await mk('Filter Recent', [18]);
    old = await mk('Filter Old', [200, 100, 60]);
    never = (await makeSong('Filter Never')).id;
  });

  it('shows the play numbers on every row from one query', async () => {
    const rows = await list({ q: 'filter' });
    const byTitle = new Map(rows.map((r) => [r.title, r]));
    expect(byTitle.get('Filter Old')).toMatchObject({ timesPlayed: 3, lastKey: 'C' });
    expect(byTitle.get('Filter Never')).toMatchObject({
      timesPlayed: 0,
      lastPlayedAt: null,
      lastKey: null,
    });
    expect(byTitle.get('Filter Recent')?.lastPlayedAt).toBeInstanceOf(Date);
  });

  it('"not played in N days" excludes never-played songs and recent ones (AC-03.5)', async () => {
    const in30 = (await list({ q: 'filter', notPlayedDays: '30' })).map((r) => r.id);
    expect(in30).toEqual([old]);
    const in15 = (await list({ q: 'filter', notPlayedDays: '15' })).map((r) => r.id);
    expect(new Set(in15)).toEqual(new Set([recent, old]));
  });

  it('"never played" is its own filter and adds up with the days filter', async () => {
    expect((await list({ q: 'filter', neverPlayed: '1' })).map((r) => r.id)).toEqual([never]);
    const both = (await list({ q: 'filter', neverPlayed: '1', notPlayedDays: '30' })).map(
      (r) => r.id,
    );
    expect(new Set(both)).toEqual(new Set([never, old]));
  });

  it('sorts by most played and by least recently played (never first)', async () => {
    expect((await list({ q: 'filter', sort: 'most_played' })).map((r) => r.id)).toEqual([
      old,
      recent,
      never,
    ]);
    expect((await list({ q: 'filter', sort: 'least_recent' })).map((r) => r.id)).toEqual([
      never,
      old,
      recent,
    ]);
  });

  it('ignores bad filter values', () => {
    expect(
      listSongsInputSchema.parse({ notPlayedDays: 'abc', sort: 'nonsense', neverPlayed: 'x' }),
    ).toMatchObject({
      notPlayedDays: undefined,
      sort: 'recent',
      neverPlayed: false,
    });
    expect(listSongsInputSchema.parse({ notPlayedDays: '0' }).notPlayedDays).toBeUndefined();
  });
});
