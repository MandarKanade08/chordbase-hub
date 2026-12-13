import { and, eq } from 'drizzle-orm';
import { getSongBriefs } from '@/features/songs';
import { recordActivity } from '@/lib/activity';
import { requireActor } from '@/lib/authz';
import type { Db } from '@/lib/db/types';
import { DomainError } from '@/lib/result';
import { OPS, type EventsCtx } from './ops';
import { events, setlistItems, type SetlistItemRow } from './schema';
import { addItem, type AddedItem } from './setlist';
import type { AddUnplannedPerformanceInput, RecordPerformanceInput } from './validation';

// Performance tracking (FR-08). The *played date* is never stored: it is the event's start time,
// so history statistics are derived and always agree with the records (BR-08.3, ADR-0006).

const VERB: Record<RecordPerformanceInput['status'], string> = {
  played: 'played',
  skipped: 'skipped',
  planned: 'set back to planned',
};

/**
 * Set a setlist item to planned, played or skipped, with the key actually played and notes.
 * Corrections in any direction are allowed (BR-08.4) and touch this item only (BR-08.6).
 */
export async function recordPerformance(
  ctx: EventsCtx,
  input: RecordPerformanceInput,
): Promise<SetlistItemRow> {
  const actor = requireActor(ctx.actor, OPS.recordPerformance.role);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const [found] = await db
      .select()
      .from(setlistItems)
      .where(and(eq(setlistItems.bandId, actor.bandId), eq(setlistItems.id, input.id)));
    if (!found) throw new DomainError('NOT_FOUND', 'Song in setlist not found.');
    const [event] = await db
      .select()
      .from(events)
      .where(and(eq(events.bandId, actor.bandId), eq(events.id, found.eventId)))
      .for('update');
    if (!event) throw new DomainError('NOT_FOUND', 'Event not found.');
    if (event.archivedAt) {
      throw new DomainError('CONFLICT', 'This event is archived. Restore it before changing it.');
    }
    if (event.status === 'cancelled') {
      throw new DomainError('CONFLICT', 'This event is cancelled, so nothing can be recorded.');
    }

    const now = ctx.clock.now();
    const played = input.status === 'played';
    const recorded = input.status !== 'planned';
    const [row] = await db
      .update(setlistItems)
      .set({
        status: input.status,
        // Both keys are kept; the actual one starts as the planned one (BR-08.1).
        actualKey: played ? (input.actualKey ?? found.plannedKey) : null,
        performanceNotes: recorded ? (input.performanceNotes ?? null) : null,
        recordedBy: recorded ? actor.userId : null,
        recordedAt: recorded ? now : null,
        updatedBy: actor.userId,
        updatedAt: now,
      })
      .where(eq(setlistItems.id, found.id))
      .returning();
    if (!row) throw new DomainError('NOT_FOUND', 'Song in setlist not found.');

    const brief = (await getSongBriefs(db, actor.bandId, [row.songId])).get(row.songId);
    const changed = found.status !== row.status;
    await recordActivity(db, ctx.clock, actor, {
      verb: changed ? 'performance.status_changed' : 'performance.updated',
      entityType: 'setlist_item',
      entityId: row.id,
      summary: (name) =>
        changed
          ? `${name} marked ${brief?.title ?? 'a song'} as ${VERB[row.status]} at ${event.name}`
          : `${name} updated the record of ${brief?.title ?? 'a song'} at ${event.name}`,
    });
    return row;
  });
}

/** A song that was played without being planned (US-08.3): added at the end as played. */
export async function addUnplannedPerformance(
  ctx: EventsCtx,
  input: AddUnplannedPerformanceInput,
): Promise<AddedItem> {
  return addItem(
    ctx,
    { eventId: input.eventId, songId: input.songId, newSong: input.newSong },
    OPS.addUnplanned.role,
    { actualKey: input.actualKey, performanceNotes: input.performanceNotes },
  );
}
