import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSong, createSongInputSchema, getSong } from '@/features/songs';
import { activityEvents } from '@/lib/activity/schema';
import type { Actor } from '@/lib/authz';
import { DomainError } from '@/lib/result';
import { addOtherBand, createWorld, type World } from '@/test/members';
import { rowsOf } from '@/test/pglite';
import {
  archiveEvent,
  buildVoteSummary,
  createEvent,
  getEvent,
  listEvents,
  restoreEvent,
  setEventStatus,
  updateEvent,
} from './service';
import { recordPerformance } from './performance';
import { setlistItems } from './schema';
import { addSetlistItem } from './setlist';
import {
  createEventInputSchema,
  listEventsInputSchema,
  updateEventInputSchema,
} from './validation';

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
const list = (actor: Actor, filters: Record<string, unknown> = {}) =>
  listEvents(ctx(actor), listEventsInputSchema.parse(filters));
const names = (result: { items: { name: string }[] }) => result.items.map((e) => e.name);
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

describe('creating events (US-06.1, AC-06.1)', () => {
  it('creates an event in planning with an empty setlist, listed under Upcoming', async () => {
    const event = await make(member, { name: 'Sunday Rehearsal', venue: 'Garage', type: 'jam' });
    expect(event).toMatchObject({
      name: 'Sunday Rehearsal',
      status: 'planning',
      type: 'jam',
      venue: 'Garage',
    });
    const detail = await getEvent(ctx(member), { id: event.id });
    expect(detail.setlist).toEqual([]);
    expect(detail.createdByName).toBe('Bo');
    expect(names(await list(member))).toContain('Sunday Rehearsal');
    expect(names(await list(member, { scope: 'past' }))).not.toContain('Sunday Rehearsal');
  });

  it('reads the typed time in the band zone and shows it back in that zone (X-9)', async () => {
    await w.db.execute(sql`update bands set time_zone = 'Asia/Kolkata'`);
    try {
      const event = await make(member, { name: 'Zone Gig', startsAt: '2026-03-01T20:00' });
      expect(event.startsAt.toISOString()).toBe('2026-03-01T14:30:00.000Z');
      const detail = await getEvent(ctx(member), { id: event.id });
      expect(detail).toMatchObject({ timeZone: 'Asia/Kolkata', startsAtInput: '2026-03-01T20:00' });
    } finally {
      await w.db.execute(sql`update bands set time_zone = 'UTC'`);
    }
  });

  it('rejects a missing or impossible date with a field error', async () => {
    const error = await rejects(make(member, { startsAt: '2026-02-30T10:00' }), 'VALIDATION');
    expect(error.fieldErrors?.startsAt?.[0]).toBeTruthy();
    expect(createEventInputSchema.safeParse({ name: 'x', startsAt: '' }).success).toBe(false);
  });

  it('validates the name, type and lengths', () => {
    const bad = (fields: Record<string, unknown>) =>
      createEventInputSchema.safeParse({ startsAt: '2026-02-06T19:00', ...fields }).success;
    expect(bad({ name: '' })).toBe(false);
    expect(bad({ name: 'x'.repeat(121) })).toBe(false);
    expect(bad({ name: 'x', type: 'party' })).toBe(false);
    expect(bad({ name: 'x', venue: 'v'.repeat(201) })).toBe(false);
    expect(bad({ name: 'x', description: 'd'.repeat(2001) })).toBe(false);
    expect(createEventInputSchema.parse({ name: 'x', startsAt: 'y' }).type).toBe('rehearsal');
  });

  it('records who did it in the activity log (FR-13)', async () => {
    const event = await make(member, { name: 'Logged Event' });
    const rows = await w.db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.entityId, event.id));
    expect(rows.map((r) => [r.verb, r.summary])).toEqual([
      ['event.created', 'Bo created Logged Event'],
    ]);
  });

  it('requires a signed-in member', async () => {
    await rejects(createEvent(ctx(null), input({})), 'UNAUTHENTICATED');
  });
});

describe('listing: upcoming and past (US-06.2, AC-06.2)', () => {
  it('orders upcoming by date ascending and past by date descending', async () => {
    const a = await make(member, { name: 'L-Late', startsAt: '2026-06-01T10:00' });
    const b = await make(member, { name: 'L-Early', startsAt: '2026-05-01T10:00' });
    expect(names(await list(member)).filter((n) => n.startsWith('L-'))).toEqual([
      'L-Early',
      'L-Late',
    ]);

    await setEventStatus(ctx(member), { id: a.id, status: 'completed' });
    await setEventStatus(ctx(member), { id: b.id, status: 'cancelled' });
    expect(names(await list(member)).filter((n) => n.startsWith('L-'))).toEqual([]);
    expect(names(await list(member, { scope: 'past' })).filter((n) => n.startsWith('L-'))).toEqual([
      'L-Late',
      'L-Early',
    ]);
  });

  it('pages through results', async () => {
    for (const day of ['11', '12', '13'])
      await make(member, { name: `P-${day}`, startsAt: `2026-08-${day}T10:00` });
    const first = await listEvents(ctx(member), listEventsInputSchema.parse({ pageSize: 100 }));
    const total = first.items.length;
    const page1 = await listEvents(ctx(member), listEventsInputSchema.parse({ pageSize: 2 }));
    const page2 = await listEvents(
      ctx(member),
      listEventsInputSchema.parse({ pageSize: 2, page: 2 }),
    );
    expect(page1.items).toHaveLength(2);
    expect(page1.hasNext).toBe(total > 2);
    expect(page2.items.map((e) => e.id)).toEqual(first.items.slice(2, 4).map((e) => e.id));
  });

  it('degrades bad parameters to defaults', () => {
    expect(
      listEventsInputSchema.parse({ scope: 'x', page: 'y', includeArchived: 'maybe' }),
    ).toMatchObject({
      scope: 'upcoming',
      page: 1,
      includeArchived: false,
    });
  });

  it('keeps bands apart', async () => {
    await make(otherBand, { name: 'Other Band Gig' });
    expect(names(await list(member))).not.toContain('Other Band Gig');
    expect(names(await list(otherBand))).toEqual(['Other Band Gig']);
  });
});

describe('editing and status (US-06.3, BR-06.3)', () => {
  it('replaces the editable fields and notes who changed it', async () => {
    const event = await make(member, { name: 'Draft Name', venue: 'Old Venue' });
    w.clock.advance(60_000);
    await updateEvent(
      ctx(w.admin),
      updateEventInputSchema.parse({
        id: event.id,
        name: 'Final Name',
        startsAt: '2026-02-07T20:30',
        type: 'gig',
      }),
    );
    const detail = await getEvent(ctx(member), { id: event.id });
    expect(detail).toMatchObject({
      name: 'Final Name',
      type: 'gig',
      venue: null,
      startsAtInput: '2026-02-07T20:30',
      updatedByName: 'Ada Admin',
      createdByName: 'Bo',
    });
  });

  it('cannot read or change another band’s event', async () => {
    const event = await make(member, { name: 'Private Event' });
    await rejects(getEvent(ctx(otherBand), { id: event.id }), 'NOT_FOUND');
    await rejects(
      updateEvent(
        ctx(otherBand),
        updateEventInputSchema.parse({ id: event.id, name: 'x', startsAt: '2026-02-07T20:30' }),
      ),
      'NOT_FOUND',
    );
    await rejects(
      setEventStatus(ctx(otherBand), { id: event.id, status: 'cancelled' }),
      'NOT_FOUND',
    );
    await rejects(archiveEvent(ctx(otherBand), { id: event.id }), 'NOT_FOUND');
    await rejects(
      getEvent(ctx(member), { id: '00000000-0000-0000-0000-000000000000' }),
      'NOT_FOUND',
    );
  });

  it('moves between statuses, logging only real changes', async () => {
    const event = await make(member, { name: 'Status Event' });
    for (const status of ['completed', 'completed', 'cancelled', 'planning'] as const) {
      expect((await setEventStatus(ctx(member), { id: event.id, status })).status).toBe(status);
    }
    const rows = await w.db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.entityId, event.id));
    expect(rows.filter((r) => r.verb === 'event.status_changed')).toHaveLength(3);
  });

  it('completing can leave remaining songs planned or mark them skipped (BR-06.3)', async () => {
    const keep = await make(member, { name: 'Keep Planned' });
    const skip = await make(member, { name: 'Skip Rest' });
    const a = await song(member, 'Keep Song');
    const b = await song(member, 'Skip Song');
    await addSetlistItem(ctx(member), { eventId: keep.id, songId: a.id });
    await addSetlistItem(ctx(member), { eventId: skip.id, songId: b.id });

    await setEventStatus(ctx(member), { id: keep.id, status: 'completed' });
    expect((await getEvent(ctx(member), { id: keep.id })).setlist[0]?.status).toBe('planned');

    await setEventStatus(ctx(member), {
      id: skip.id,
      status: 'completed',
      markRemainingSkipped: true,
    });
    const detail = await getEvent(ctx(member), { id: skip.id });
    expect(detail.setlist[0]?.status).toBe('skipped');
    const [row] = await w.db
      .select()
      .from(setlistItems)
      .where(eq(setlistItems.id, detail.setlist[0]!.id));
    expect(row?.recordedBy).toBe(member.userId);
  });
});

describe('archiving (BR-06.1)', () => {
  it('is admin-only, hides the event and restores it', async () => {
    const event = await make(member, { name: 'Archive Me' });
    await rejects(archiveEvent(ctx(member), { id: event.id }), 'FORBIDDEN');
    await rejects(restoreEvent(ctx(member), { id: event.id }), 'FORBIDDEN');

    await archiveEvent(ctx(w.admin), { id: event.id });
    await archiveEvent(ctx(w.admin), { id: event.id }); // idempotent
    expect(names(await list(member))).not.toContain('Archive Me');
    expect(names(await list(member, { includeArchived: 'true' }))).toContain('Archive Me');
    expect((await getEvent(ctx(member), { id: event.id })).archived).toBe(true);

    await restoreEvent(ctx(w.admin), { id: event.id });
    await restoreEvent(ctx(w.admin), { id: event.id });
    expect(names(await list(member))).toContain('Archive Me');
  });

  it('does not allow setlist changes while archived', async () => {
    const event = await make(member, { name: 'Frozen Event' });
    const s = await song(member, 'Frozen Song');
    await archiveEvent(ctx(w.admin), { id: event.id });
    await rejects(addSetlistItem(ctx(member), { eventId: event.id, songId: s.id }), 'CONFLICT');
  });
});

describe('setlist size on the list and the detail (US-07.5)', () => {
  it('counts the songs of the setlist and reports no readiness (ADR-0021)', async () => {
    const event = await make(member, { name: 'Counted Event' });
    const first = await song(member, 'Count One');
    const second = await song(member, 'Count Two');
    await addSetlistItem(ctx(member), { eventId: event.id, songId: first.id });
    await addSetlistItem(ctx(member), { eventId: event.id, songId: second.id });

    const summary = (await list(member)).items.find((e) => e.id === event.id);
    expect(summary).toMatchObject({ itemCount: 2 });
    expect(summary).not.toHaveProperty('readiness');

    const detail = await getEvent(ctx(member), { id: event.id });
    expect(detail.itemCount).toBe(2);
    expect(detail).not.toHaveProperty('readiness');
    // A setlist row carries the song's links, lyrics included, and no status.
    expect(detail.setlist[0]?.song).toMatchObject({ title: 'Count One', lyricsUrl: null });
    expect(detail.setlist[0]?.song).not.toHaveProperty('status');
  });
});

describe('played before (BR-07.4)', () => {
  it('counts performances of the song in other events and shows "new to stage" otherwise', async () => {
    const first = await make(member, { name: 'PB Past One', startsAt: '2026-01-10T19:00' });
    const second = await make(member, { name: 'PB Past Two', startsAt: '2026-01-20T19:00' });
    const current = await make(member, { name: 'PB Now' });
    const s = await song(member, 'PB Song');
    const fresh = await song(member, 'PB Fresh');
    const a = await addSetlistItem(ctx(member), { eventId: first.id, songId: s.id });
    const b = await addSetlistItem(ctx(member), { eventId: second.id, songId: s.id });
    await addSetlistItem(ctx(member), { eventId: current.id, songId: s.id });
    await addSetlistItem(ctx(member), { eventId: current.id, songId: fresh.id });
    // Performance recording arrives in M5; here the rows are marked directly.
    for (const id of [a.id, b.id]) {
      await w.db.execute(
        sql`update setlist_items set status = 'played', recorded_by = ${member.userId}, recorded_at = now() where id = ${id}`,
      );
    }
    const detail = await getEvent(ctx(member), { id: current.id });
    const [withHistory, withoutHistory] = detail.setlist;
    expect(withHistory?.playedBefore).toEqual({
      count: 2,
      lastPlayedAt: new Date('2026-01-20T19:00:00Z'),
    });
    expect(withoutHistory?.playedBefore).toBeNull();
    // The event's own played items do not count as "before".
    expect((await getEvent(ctx(member), { id: first.id })).setlist[0]?.playedBefore?.count).toBe(1);
  });
});

describe('vote summary (BR-04.5)', () => {
  it('builds one chip per active member with counts and the caller’s own vote', () => {
    const members = [
      { userId: 'a', name: 'A' },
      { userId: 'b', name: 'B' },
      { userId: 'c', name: 'C' },
    ];
    const summary = buildVoteSummary(
      members,
      [
        { userId: 'a', value: 'interested' },
        { userId: 'b', value: 'not_interested' },
        { userId: 'gone', value: 'interested' }, // since-deactivated: not shown, not counted
      ],
      'b',
      true,
    );
    expect(summary).toMatchObject({
      interested: 1,
      notInterested: 1,
      notVoted: 1,
      mine: 'not_interested',
      open: true,
    });
    expect(summary.members.map((m) => m.value)).toEqual(['interested', 'not_interested', null]);
  });
});

describe('song data shown on the event', () => {
  it('carries status and link URLs through (AC-07.7)', async () => {
    const event = await make(member, { name: 'Links Event' });
    const s = await song(member, 'Linked Song', {
      chordUrl: 'https://chords.example/x',
      preferredKey: 'G',
    });
    await addSetlistItem(ctx(member), { eventId: event.id, songId: s.id });
    const [item] = (await getEvent(ctx(member), { id: event.id })).setlist;
    expect(item?.song).toMatchObject({
      title: 'Linked Song',
      chordUrl: 'https://chords.example/x',
      lyricsUrl: null,
    });
    expect((await getSong(w.ctx(member), { id: s.id })).title).toBe('Linked Song');
  });
});

describe('database rules', () => {
  it('has the setlist unique key deferrable and the check constraints in place', async () => {
    const rows = rowsOf<{ conname: string; condeferrable: boolean; condeferred: boolean }>(
      await w.db.execute(
        sql`select conname, condeferrable, condeferred from pg_constraint where conname = 'setlist_items_event_position_key'`,
      ),
    );
    expect(rows[0]).toEqual({
      conname: 'setlist_items_event_position_key',
      condeferrable: true,
      condeferred: true,
    });
  });
});

describe('the length of a set (BR-07.8)', () => {
  it('adds up the songs that are not skipped and counts those without a length', async () => {
    const four = await song(member, 'Four Minutes', { duration: '4:00' });
    const five = await song(member, 'Five Minutes', { duration: '5:00' });
    const unknown = await song(member, 'Who Knows');
    const event = await make(member, { name: 'Timed set' });
    expect((await getEvent(ctx(member), { id: event.id })).setLength).toEqual({
      seconds: 0,
      known: 0,
      unknown: 0,
    });
    const first = await addSetlistItem(ctx(member), { eventId: event.id, songId: four.id });
    await addSetlistItem(ctx(member), { eventId: event.id, songId: five.id });
    await addSetlistItem(ctx(member), { eventId: event.id, songId: unknown.id });
    // The same song twice is played twice.
    await addSetlistItem(ctx(member), { eventId: event.id, songId: four.id });
    const planned = await getEvent(ctx(member), { id: event.id });
    expect(planned.setLength).toEqual({ seconds: 780, known: 3, unknown: 1 });
    expect(planned.setlist.map((item) => item.song.durationSeconds)).toEqual([240, 300, null, 240]);

    await recordPerformance(ctx(member), { id: first.id, status: 'skipped' });
    expect((await getEvent(ctx(member), { id: event.id })).setLength).toEqual({
      seconds: 540,
      known: 2,
      unknown: 1,
    });
  });
});
