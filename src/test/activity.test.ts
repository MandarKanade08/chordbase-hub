import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { activityEvents } from '@/lib/activity/schema';
import { createEvent } from '@/features/events/service';
import {
  addSetlistItem,
  castVote,
  reorderSetlist,
  updateSetlistItem,
} from '@/features/events/setlist';
import { createEventInputSchema } from '@/features/events/validation';
import { setActive, setRole } from '@/features/members/service';
import { createSong } from '@/features/songs/service';
import { createSongInputSchema } from '@/features/songs/validation';
import { createWorld, type World } from './members';

let w: World;
beforeAll(async () => {
  w = await createWorld();
});
afterAll(async () => {
  await w.close();
});

const verbs = async () =>
  (await w.db.select().from(activityEvents).where(eq(activityEvents.bandId, w.band))).map(
    (r) => r.verb,
  );
const summariesOf = async (verb: string) =>
  (await w.db.select().from(activityEvents).where(eq(activityEvents.verb, verb))).map(
    (r) => r.summary,
  );

describe('activity log completeness (FR-13)', () => {
  it('logs setlist edits, reorders and votes in the same transaction', async () => {
    const bo = await w.addMember('bo@example.com', 'Bo');
    const event = await createEvent(
      w.ctx(bo),
      createEventInputSchema.parse({ name: 'Log gig', startsAt: '2026-03-01T19:00' }),
    );
    const a = await createSong(w.ctx(bo), createSongInputSchema.parse({ title: 'Song A' }));
    const b = await createSong(w.ctx(bo), createSongInputSchema.parse({ title: 'Song B' }));
    const one = await addSetlistItem(w.ctx(bo), { eventId: event.id, songId: a.id });
    const two = await addSetlistItem(w.ctx(bo), { eventId: event.id, songId: b.id });

    await updateSetlistItem(w.ctx(bo), { id: one.id, plannedKey: 'G', planNotes: 'slow' });
    // Same order: nothing to log. New order: one entry.
    await reorderSetlist(w.ctx(bo), { eventId: event.id, orderedItemIds: [one.id, two.id] });
    await reorderSetlist(w.ctx(bo), { eventId: event.id, orderedItemIds: [two.id, one.id] });
    await castVote(w.ctx(bo), { setlistItemId: one.id, value: 'interested' });
    await castVote(w.ctx(bo), { setlistItemId: one.id, value: null });

    expect(await summariesOf('setlist.item_updated')).toEqual([
      'Bo changed the key or notes of Song A in Log gig',
    ]);
    expect(await summariesOf('setlist.reordered')).toEqual(['Bo reordered the setlist of Log gig']);
    expect(await summariesOf('vote.cast')).toEqual(['Bo voted interested in Song A for Log gig']);
    expect(await verbs()).toContain('vote.cleared');
  });

  it('logs member changes', async () => {
    const cy = await w.addMember('cy@example.com', 'Cy');
    await setRole(w.ctx(w.admin), { userId: cy.userId, role: 'admin' });
    await setActive(w.ctx(w.admin), { userId: cy.userId, active: false });
    await setActive(w.ctx(w.admin), { userId: cy.userId, active: true });
    const all = await verbs();
    for (const verb of [
      'member.joined',
      'member.role_changed',
      'member.deactivated',
      'member.reactivated',
    ]) {
      expect(all).toContain(verb);
    }
    expect((await summariesOf('member.joined')).some((s) => /Cy joined the band/.test(s))).toBe(
      true,
    );
  });
});
