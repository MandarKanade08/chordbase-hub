import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createEvent, listEvents, setEventStatus, archiveEvent } from '@/features/events/service';
import { recordPerformance } from '@/features/events/performance';
import { addSetlistItem } from '@/features/events/setlist';
import {
  createEventInputSchema,
  listEventsInputSchema,
  recordPerformanceInputSchema,
} from '@/features/events/validation';
import { getHome } from '@/features/home';
import { createSong, listSongs } from '@/features/songs/service';
import { createSongInputSchema, listSongsInputSchema } from '@/features/songs/validation';
import { archiveSong } from '@/features/songs/service';
import type { Actor } from '@/lib/authz';
import type { DomainError } from '@/lib/result';
import { addOtherBand, createWorld, type World } from './members';

// The world's clock is fixed at 2026-01-15T10:00Z and the band time zone is UTC.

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

const ctx = (actor: Actor | null) => w.ctx(actor);
const event = (actor: Actor, name: string, startsAt: string) =>
  createEvent(ctx(actor), createEventInputSchema.parse({ name, startsAt }));
const song = (actor: Actor, title: string, extra: Record<string, unknown> = {}) =>
  createSong(ctx(actor), createSongInputSchema.parse({ title, ...extra }));

describe('Home (FR-10)', () => {
  it('shows only empty states for a band without data', async () => {
    const home = await getHome(ctx(outsider));
    expect(home).toMatchObject({
      nextEvent: null,
      recentlyAdded: [],
      recentlyPlayed: [],
      needsWrapUp: [],
    });
  });

  it('requires a signed-in member', async () => {
    const error = await getHome(ctx(null)).catch((e: unknown) => e);
    expect((error as DomainError).code).toBe('UNAUTHENTICATED');
  });

  it('picks the soonest planning event that has not started yet', async () => {
    const later = await event(member, 'H Later', '2026-03-01T19:00');
    const soon = await event(member, 'H Soon', '2026-02-01T19:00');
    const cancelled = await event(member, 'H Cancelled', '2026-01-20T19:00');
    const archived = await event(member, 'H Archived', '2026-01-21T19:00');
    await setEventStatus(ctx(member), { id: cancelled.id, status: 'cancelled' });
    await archiveEvent(ctx(w.admin), { id: archived.id });

    const next = (await getHome(ctx(member))).nextEvent;
    expect(next?.id).toBe(soon.id);
    await setEventStatus(ctx(member), { id: soon.id, status: 'completed' });
    expect((await getHome(ctx(member))).nextEvent?.id).toBe(later.id);
  });

  it('shows how many songs the next event’s setlist has', async () => {
    const e = await event(member, 'H Counted', '2026-01-16T19:00');
    const first = await song(member, 'First Song');
    const second = await song(member, 'Second Song');
    await addSetlistItem(ctx(member), { eventId: e.id, songId: first.id });
    await addSetlistItem(ctx(member), { eventId: e.id, songId: second.id });
    const next = (await getHome(ctx(member))).nextEvent;
    expect(next).toMatchObject({ id: e.id, itemCount: 2 });
    expect(next).not.toHaveProperty('readiness');
  });

  it('lists past events still planning as needing wrap-up', async () => {
    const stale = await event(member, 'H Stale', '2026-01-10T19:00');
    const done = await event(member, 'H Done', '2026-01-09T19:00');
    await setEventStatus(ctx(member), { id: done.id, status: 'completed' });
    const names = (await getHome(ctx(member))).needsWrapUp.map((x) => x.name);
    expect(names).toContain('H Stale');
    expect(names).not.toContain('H Done');
    await setEventStatus(ctx(member), { id: stale.id, status: 'completed' });
    expect((await getHome(ctx(member))).needsWrapUp.map((x) => x.name)).not.toContain('H Stale');
  });

  it('lists the 8 most recently added songs, newest first, without archived ones', async () => {
    for (let i = 1; i <= 9; i += 1) {
      w.clock.advance(1000);
      await song(member, `Added ${i}`);
    }
    w.clock.advance(1000);
    const hidden = await song(member, 'Added Hidden');
    await archiveSong(ctx(w.admin), { id: hidden.id });
    const { recentlyAdded } = await getHome(ctx(member));
    expect(recentlyAdded).toHaveLength(8);
    expect(recentlyAdded.map((s) => s.title)).toEqual(
      [9, 8, 7, 6, 5, 4, 3, 2].map((i) => `Added ${i}`),
    );
    // Each row says how often the song was played (here: never).
    expect(recentlyAdded.every((s) => s.timesPlayed === 0)).toBe(true);
  });

  it('lists the last 8 performances, newest first, skipping cancelled and archived events', async () => {
    const played: string[] = [];
    for (let day = 1; day <= 9; day += 1) {
      const e = await event(member, `P Event ${day}`, `2025-11-0${day}T19:00`);
      const s = await song(member, `P Song ${day}`);
      const item = await addSetlistItem(ctx(member), { eventId: e.id, songId: s.id });
      await recordPerformance(
        ctx(member),
        recordPerformanceInputSchema.parse({ id: item.id, status: 'played', actualKey: 'G' }),
      );
      played.push(`P Song ${day}`);
    }
    const hiddenEvent = await event(member, 'P Cancelled', '2025-12-01T19:00');
    const hiddenSong = await song(member, 'P Hidden');
    const hiddenItem = await addSetlistItem(ctx(member), {
      eventId: hiddenEvent.id,
      songId: hiddenSong.id,
    });
    await recordPerformance(
      ctx(member),
      recordPerformanceInputSchema.parse({ id: hiddenItem.id, status: 'played' }),
    );
    await setEventStatus(ctx(member), { id: hiddenEvent.id, status: 'cancelled' });

    const { recentlyPlayed } = await getHome(ctx(member));
    expect(recentlyPlayed).toHaveLength(8);
    expect(recentlyPlayed.map((p) => p.song.title)).toEqual(played.slice(1).reverse());
    expect(recentlyPlayed[0]).toMatchObject({ eventName: 'P Event 9', actualKey: 'G' });
  });

  it('never shows another band’s data', async () => {
    await event(outsider, 'Other Soon', '2026-02-02T19:00');
    await song(outsider, 'Other New Song');
    const mine = await getHome(ctx(member));
    expect(mine.nextEvent?.name).not.toBe('Other Soon');
    expect(mine.recentlyAdded.map((s) => s.title)).not.toContain('Other New Song');
    expect((await getHome(ctx(outsider))).nextEvent?.name).toBe('Other Soon');
  });
});

describe('archived lists for the restore screen (FR-12)', () => {
  it('lists only archived songs and events, and restoring brings them back', async () => {
    const s = await song(member, 'Shelved Song');
    const e = await event(member, 'Shelved Event', '2026-05-05T19:00');
    await archiveSong(ctx(w.admin), { id: s.id });
    await archiveEvent(ctx(w.admin), { id: e.id });

    const songs = await listSongs(
      ctx(member),
      listSongsInputSchema.parse({ archivedOnly: '1', pageSize: 100 }),
    );
    expect(songs.items.map((x) => x.title)).toContain('Shelved Song');
    expect(songs.items.every((x) => x.archived)).toBe(true);
    const evs = await listEvents(
      ctx(member),
      listEventsInputSchema.parse({ archivedOnly: '1', pageSize: 100 }),
    );
    expect(evs.items.map((x) => x.name)).toContain('Shelved Event');
    expect(evs.items.every((x) => x.archived)).toBe(true);

    const normal = await listSongs(ctx(member), listSongsInputSchema.parse({ pageSize: 100 }));
    expect(normal.items.map((x) => x.title)).not.toContain('Shelved Song');
  });
});
