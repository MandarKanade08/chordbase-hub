import { and, asc, eq, gt, gte, sql } from 'drizzle-orm';
import { createSong, getSongBriefs } from '@/features/songs';
import { recordActivity } from '@/lib/activity';
import { requireActor, type Actor } from '@/lib/authz';
import type { Db } from '@/lib/db/types';
import { DomainError } from '@/lib/result';
import { OPS, type EventsCtx } from './ops';
import {
  events,
  setlistItemVotes,
  setlistItems,
  type EventRow,
  type SetlistItemRow,
} from './schema';
import type { AddSetlistItemInput, UpdateSetlistItemInput, VoteValue } from './validation';

// Setlist commands (FR-07) and votes (FR-04). Every command locks the event row first, so two
// members editing the same setlist take turns and positions stay 1..n (ADR-0014, AC-07.4).

async function lockEvent(db: Db, bandId: string, eventId: string): Promise<EventRow> {
  const [row] = await db
    .select()
    .from(events)
    .where(and(eq(events.bandId, bandId), eq(events.id, eventId)))
    .for('update');
  if (!row) throw new DomainError('NOT_FOUND', 'Event not found.');
  if (row.archivedAt) {
    throw new DomainError('CONFLICT', 'This event is archived. Restore it before changing it.');
  }
  return row;
}

/** A cancelled event keeps its setlist exactly as it was (the event page says so). */
function assertNotCancelled(event: EventRow): void {
  if (event.status === 'cancelled') {
    throw new DomainError('CONFLICT', 'This event is cancelled, so its setlist is frozen.');
  }
}

async function loadItem(db: Db, bandId: string, id: string): Promise<SetlistItemRow> {
  const [row] = await db
    .select()
    .from(setlistItems)
    .where(and(eq(setlistItems.bandId, bandId), eq(setlistItems.id, id)));
  if (!row) throw new DomainError('NOT_FOUND', 'Song in setlist not found.');
  return row;
}

export interface AddedItem {
  id: string;
  songId: string;
  position: number;
  /** The song was already in this setlist: allowed (a reprise), shown as a gentle warning (BR-07.1). */
  alreadyInSetlist: boolean;
}

/**
 * Add a song to an event. With `newSong` the song is created in the same transaction (AC-07.6),
 * through the same duplicate guard as the Songbook (`CONFLICT` with `matches` unless confirmed).
 */
export async function addSetlistItem(
  ctx: EventsCtx,
  input: AddSetlistItemInput,
): Promise<AddedItem> {
  return addItem(ctx, input, OPS.addItem.role);
}

/** What an impromptu song was played in (FR-08): it is recorded as played straight away. */
export interface UnplannedPerformance {
  actualKey?: string | undefined;
  performanceNotes?: string | undefined;
}

/**
 * Shared by "add to the setlist" and "add a song that was not planned". The latter appends the
 * song at the end, flagged `isUnplanned`, already `played` with who recorded it (BR-08.5).
 */
export async function addItem(
  ctx: EventsCtx,
  input: AddSetlistItemInput,
  role: 'member' | 'admin',
  unplanned?: UnplannedPerformance,
): Promise<AddedItem> {
  const actor = requireActor(ctx.actor, role);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const event = await lockEvent(db, actor.bandId, input.eventId);
    if (event.status === 'cancelled') {
      throw new DomainError('CONFLICT', 'This event is cancelled, so songs cannot be added.');
    }

    let songId = input.songId;
    let title: string;
    let preferredKey: string | null;
    if (input.newSong) {
      // Nested transaction = savepoint: a failure here undoes the song too.
      const created = await createSong({ db, clock: ctx.clock, actor }, input.newSong);
      songId = created.id;
      title = created.title;
      preferredKey = created.preferredKey;
    } else {
      const brief = (await getSongBriefs(db, actor.bandId, [input.songId ?? ''])).get(
        input.songId ?? '',
      );
      if (!brief) throw new DomainError('NOT_FOUND', 'Song not found.');
      if (brief.archived) {
        throw new DomainError(
          'CONFLICT',
          'This song is archived. Ask an admin to restore it first.',
        );
      }
      title = brief.title;
      preferredKey = brief.preferredKey;
    }
    if (!songId) throw new DomainError('VALIDATION', 'Choose a song.');

    const existing = await db
      .select({ id: setlistItems.id, songId: setlistItems.songId })
      .from(setlistItems)
      .where(eq(setlistItems.eventId, event.id));
    const position = Math.min(
      unplanned ? existing.length + 1 : (input.position ?? existing.length + 1),
      existing.length + 1,
    );
    if (position <= existing.length) {
      // Make room; the unique position key is deferred, so the shift is legal mid-transaction.
      await db
        .update(setlistItems)
        .set({ position: sql`${setlistItems.position} + 1` })
        .where(and(eq(setlistItems.eventId, event.id), gte(setlistItems.position, position)));
    }
    const now = ctx.clock.now();
    const [item] = await db
      .insert(setlistItems)
      .values({
        bandId: actor.bandId,
        eventId: event.id,
        songId,
        position,
        // BR-07.3: defaults to the song's preferred key. An impromptu song has no plan.
        plannedKey: unplanned ? null : (input.plannedKey ?? preferredKey),
        planNotes: input.planNotes ?? null,
        ...(unplanned
          ? {
              status: 'played' as const,
              isUnplanned: true,
              actualKey: unplanned.actualKey ?? preferredKey,
              performanceNotes: unplanned.performanceNotes ?? null,
              recordedBy: actor.userId,
              recordedAt: now,
            }
          : {}),
        createdBy: actor.userId,
        createdAt: now,
        updatedBy: actor.userId,
        updatedAt: now,
      })
      .returning();
    if (!item) throw new Error('setlist item was not created');
    await recordActivity(db, ctx.clock, actor, {
      verb: unplanned ? 'performance.added_unplanned' : 'setlist.item_added',
      entityType: 'setlist_item',
      entityId: item.id,
      summary: (name) =>
        unplanned
          ? `${name} recorded ${title} at ${event.name} (not planned)`
          : `${name} added ${title} to ${event.name}`,
    });
    return {
      id: item.id,
      songId,
      position,
      alreadyInSetlist: existing.some((e) => e.songId === songId),
    };
  });
}

/** Replaces the planned key and plan notes (a blank value clears it). */
export async function updateSetlistItem(
  ctx: EventsCtx,
  input: UpdateSetlistItemInput,
): Promise<SetlistItemRow> {
  const actor = requireActor(ctx.actor, OPS.updateItem.role);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const item = await loadItem(db, actor.bandId, input.id);
    const event = await lockEvent(db, actor.bandId, item.eventId);
    assertNotCancelled(event);
    const [row] = await db
      .update(setlistItems)
      .set({
        plannedKey: input.plannedKey ?? null,
        planNotes: input.planNotes ?? null,
        updatedBy: actor.userId,
        updatedAt: ctx.clock.now(),
      })
      .where(eq(setlistItems.id, item.id))
      .returning();
    if (!row) throw new DomainError('NOT_FOUND', 'Song in setlist not found.');
    const brief = (await getSongBriefs(db, actor.bandId, [row.songId])).get(row.songId);
    await recordActivity(db, ctx.clock, actor, {
      verb: 'setlist.item_updated',
      entityType: 'setlist_item',
      entityId: row.id,
      summary: (name) =>
        `${name} changed the key or notes of ${brief?.title ?? 'a song'} in ${event.name}`,
    });
    return row;
  });
}

/**
 * Rewrite the order from a complete list of item ids (ADR-0014). The list must be exactly the
 * event's current items; otherwise the caller's view is stale and gets `CONFLICT` to refresh.
 */
export async function reorderSetlist(
  ctx: EventsCtx,
  input: { eventId: string; orderedItemIds: string[] },
): Promise<{ id: string; position: number }[]> {
  const actor = requireActor(ctx.actor, OPS.reorder.role);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const event = await lockEvent(db, actor.bandId, input.eventId);
    assertNotCancelled(event);
    const current = await db
      .select({ id: setlistItems.id })
      .from(setlistItems)
      .where(eq(setlistItems.eventId, event.id))
      .orderBy(asc(setlistItems.position));
    const wanted = input.orderedItemIds;
    const same =
      wanted.length === current.length &&
      new Set(wanted).size === wanted.length &&
      current.every((c) => wanted.includes(c.id));
    if (!same) {
      throw new DomainError('CONFLICT', 'The setlist changed. It has been refreshed; try again.');
    }
    const changed = wanted.filter((id, index) => current[index]?.id !== id);
    if (changed.length > 0) {
      const now = ctx.clock.now();
      for (const [index, id] of wanted.entries()) {
        await db
          .update(setlistItems)
          .set({ position: index + 1, updatedBy: actor.userId, updatedAt: now })
          .where(eq(setlistItems.id, id));
      }
      await recordActivity(db, ctx.clock, actor, {
        verb: 'setlist.reordered',
        entityType: 'event',
        entityId: event.id,
        summary: (name) => `${name} reordered the setlist of ${event.name}`,
      });
    }
    return wanted.map((id, index) => ({ id, position: index + 1 }));
  });
}

/** Only items still `planned` can be removed; played or skipped ones are history (BR-07.6). */
export async function removeSetlistItem(ctx: EventsCtx, input: { id: string }): Promise<void> {
  const actor = requireActor(ctx.actor, OPS.removeItem.role);
  await ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    // The first read only says which event to lock. The item is read again once the lock is
    // held: until then someone else may have recorded it as played, or removed another song and
    // shifted its position (ADR-0014: every command works on what it sees under the lock).
    const seen = await loadItem(db, actor.bandId, input.id);
    const event = await lockEvent(db, actor.bandId, seen.eventId);
    assertNotCancelled(event);
    const item = await loadItem(db, actor.bandId, input.id);
    if (item.status !== 'planned') {
      throw new DomainError(
        'CONFLICT',
        'This song was already played or skipped, so it stays as history. Mark it as skipped instead.',
      );
    }
    const brief = (await getSongBriefs(db, actor.bandId, [item.songId])).get(item.songId);
    // Votes go with it: the composite foreign key cascades (BR-04.6).
    await db.delete(setlistItems).where(eq(setlistItems.id, item.id));
    await db
      .update(setlistItems)
      .set({ position: sql`${setlistItems.position} - 1` })
      .where(and(eq(setlistItems.eventId, event.id), gt(setlistItems.position, item.position)));
    await recordActivity(db, ctx.clock, actor, {
      verb: 'setlist.item_removed',
      entityType: 'setlist_item',
      entityId: item.id,
      summary: (name) => `${name} removed ${brief?.title ?? 'a song'} from ${event.name}`,
    });
  });
}

/**
 * Set, change or clear the caller's own vote (BR-04.4). The voter is always the caller: there is
 * no user id in the input. Votes are informational and change nothing else (BR-04.2).
 */
export async function castVote(
  ctx: EventsCtx,
  input: { setlistItemId: string; value: VoteValue | null },
): Promise<{ value: VoteValue | null }> {
  const actor: Actor = requireActor(ctx.actor, OPS.castVote.role);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const item = await loadItem(db, actor.bandId, input.setlistItemId);
    const [event] = await db
      .select()
      .from(events)
      .where(and(eq(events.bandId, actor.bandId), eq(events.id, item.eventId)));
    if (!event) throw new DomainError('NOT_FOUND', 'Event not found.');
    const open = event.status === 'planning' && item.status === 'planned';
    if (!open) {
      throw new DomainError('CONFLICT', 'Voting is closed for this song.');
    }
    if (input.value === null) {
      await db
        .delete(setlistItemVotes)
        .where(
          and(
            eq(setlistItemVotes.setlistItemId, item.id),
            eq(setlistItemVotes.userId, actor.userId),
          ),
        );
      await logVote(db, ctx, actor, item, event.name, null);
      return { value: null };
    }
    const now = ctx.clock.now();
    await db
      .insert(setlistItemVotes)
      .values({
        bandId: actor.bandId,
        setlistItemId: item.id,
        userId: actor.userId,
        value: input.value,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [setlistItemVotes.setlistItemId, setlistItemVotes.userId],
        set: { value: input.value, updatedAt: now },
      });
    await logVote(db, ctx, actor, item, event.name, input.value);
    return { value: input.value };
  });
}

/** FR-13: a vote is written to the activity log in the same transaction (AC-13). */
async function logVote(
  db: Db,
  ctx: EventsCtx,
  actor: Actor,
  item: SetlistItemRow,
  eventName: string,
  value: VoteValue | null,
): Promise<void> {
  const brief = (await getSongBriefs(db, actor.bandId, [item.songId])).get(item.songId);
  const title = brief?.title ?? 'a song';
  await recordActivity(db, ctx.clock, actor, {
    verb: value ? 'vote.cast' : 'vote.cleared',
    entityType: 'setlist_item',
    entityId: item.id,
    summary: (name) =>
      value === null
        ? `${name} cleared their vote on ${title} for ${eventName}`
        : `${name} voted ${value === 'interested' ? 'interested' : 'not interested'} in ${title} for ${eventName}`,
  });
}
