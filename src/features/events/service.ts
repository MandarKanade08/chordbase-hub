import { and, asc, desc, eq, gte, inArray, lt, ne, sql } from 'drizzle-orm';
import { getBandProfile, listMembers } from '@/features/members';
import { getPlaylist } from '@/features/playlists';
import { getSongBriefs, type SongBrief } from '@/features/songs';
import { recordActivity } from '@/lib/activity';
import { getUserSummaries } from '@/lib/auth/accounts';
import { requireActor, type Actor } from '@/lib/authz';
import type { Db } from '@/lib/db/types';
import { sumDurations, type DurationTotal } from '@/lib/music/duration';
import { DomainError } from '@/lib/result';
import { utcToZonedInput, zonedToUtc } from '@/lib/time/zoned';
import { OPS, type EventsCtx } from './ops';
import { events, setlistItemVotes, setlistItems, type EventRow } from './schema';
import {
  EVENT_STATUSES,
  type CopySource,
  type CreateEventInput,
  type EventStatus,
  type EventType,
  type ListEventsInput,
  type UpdateEventInput,
  type VoteValue,
} from './validation';

export { OPS } from './ops';
export type { EventsCtx } from './ops';

// ---- Read models -----------------------------------------------------------------------------

export interface EventSummary {
  id: string;
  name: string;
  type: EventType;
  startsAt: Date;
  venue: string | null;
  status: EventStatus;
  archived: boolean;
  itemCount: number;
}

export interface EventList {
  items: EventSummary[];
  page: number;
  hasNext: boolean;
}

export interface MemberVote {
  userId: string;
  name: string;
  value: VoteValue | null;
}

export interface VoteSummary {
  members: MemberVote[];
  interested: number;
  notInterested: number;
  notVoted: number;
  /** The caller's own vote. */
  mine: VoteValue | null;
  /** BR-04.3: only `planned` items of `planning` events. */
  open: boolean;
}

export interface SetlistItemView {
  id: string;
  position: number;
  status: 'planned' | 'played' | 'skipped';
  plannedKey: string | null;
  planNotes: string | null;
  /** The key actually played (played items only) and the notes about the performance. */
  actualKey: string | null;
  performanceNotes: string | null;
  isUnplanned: boolean;
  song: SongBrief;
  /** `null` = "new to stage". Counts `played` items of this song in other events. */
  playedBefore: { count: number; lastPlayedAt: Date } | null;
  votes: VoteSummary;
}

export interface EventDetail extends EventSummary {
  description: string | null;
  timeZone: string;
  /** `startsAt` as a datetime-local value in the band's zone, for the edit form. */
  startsAtInput: string;
  createdByName: string;
  updatedByName: string;
  updatedAt: Date;
  setlist: SetlistItemView[];
  /** The lengths of the songs that are not skipped, added up (BR-07.8). */
  setLength: DurationTotal;
}

/** The votes of one item: a chip per active member, plus counts and the caller's own vote (BR-04.5). */
export function buildVoteSummary(
  activeMembers: { userId: string; name: string }[],
  votes: { userId: string; value: VoteValue }[],
  callerId: string,
  open: boolean,
): VoteSummary {
  const byUser = new Map(votes.map((v) => [v.userId, v.value]));
  const members = activeMembers.map((m) => ({
    userId: m.userId,
    name: m.name,
    value: byUser.get(m.userId) ?? null,
  }));
  return {
    members,
    interested: members.filter((m) => m.value === 'interested').length,
    notInterested: members.filter((m) => m.value === 'not_interested').length,
    notVoted: members.filter((m) => m.value === null).length,
    mine: byUser.get(callerId) ?? null,
    open,
  };
}

// ---- Shared helpers ---------------------------------------------------------------------------

async function loadEvent(db: Db, bandId: string, id: string): Promise<EventRow> {
  const [row] = await db
    .select()
    .from(events)
    .where(and(eq(events.bandId, bandId), eq(events.id, id)))
    .limit(1);
  if (!row) throw new DomainError('NOT_FOUND', 'Event not found.');
  return row;
}

function toLocal(input: string, timeZone: string): Date {
  const instant = zonedToUtc(input, timeZone);
  if (!instant) {
    throw new DomainError('VALIDATION', 'Enter a valid date and time.', {
      fieldErrors: { startsAt: ['Enter a valid date and time.'] },
    });
  }
  return instant;
}

// ---- Starting a setlist from another list (BR-06.6) -------------------------------------------

interface SetlistSeed {
  /** How the activity log names where the songs came from; `null` for a private playlist. */
  sourceName: string | null;
  entries: { songId: string; plannedKey: string | null; planNotes: string | null }[];
}

const SOURCE_GONE = 'That list is no longer there. Choose another, or start with an empty setlist.';

/**
 * The songs a new event starts with: those of an earlier event of the band, or of one of the
 * caller's own playlists, in their order. Archived songs are left out, as they cannot be added to
 * a setlist by hand either. Read on the transaction's connection, so the copy and the new event
 * see the same state.
 */
async function loadSeed(
  ctx: EventsCtx,
  db: Db,
  actor: Actor,
  source: CopySource,
): Promise<SetlistSeed> {
  const gone = () =>
    new DomainError('VALIDATION', SOURCE_GONE, { fieldErrors: { copyFrom: [SOURCE_GONE] } });

  if (source.kind === 'playlist') {
    // The playlist service answers only for the caller's own playlists (ADR-0024): somebody
    // else's is "not found", so a member can never copy, or learn of, another member's list.
    let playlist;
    try {
      playlist = await getPlaylist({ db, clock: ctx.clock, actor }, { id: source.id });
    } catch (error) {
      if (error instanceof DomainError && error.code === 'NOT_FOUND') throw gone();
      throw error;
    }
    return {
      // A playlist's name is private and must not reach the band's activity log.
      sourceName: null,
      entries: playlist.items
        .filter((item) => !item.song.archived)
        // The member's notes on a playlist entry are private too, so they are not carried over.
        .map((item) => ({
          songId: item.song.id,
          plannedKey: item.song.preferredKey,
          planNotes: null,
        })),
    };
  }

  const [origin] = await db
    .select({ id: events.id, name: events.name })
    .from(events)
    .where(and(eq(events.bandId, actor.bandId), eq(events.id, source.id)))
    .limit(1);
  if (!origin) throw gone();
  const items = await db
    .select()
    .from(setlistItems)
    .where(and(eq(setlistItems.bandId, actor.bandId), eq(setlistItems.eventId, origin.id)))
    .orderBy(asc(setlistItems.position));
  const briefs = await getSongBriefs(
    db,
    actor.bandId,
    items.map((i) => i.songId),
  );
  return {
    sourceName: origin.name,
    entries: items.flatMap((item) => {
      const song = briefs.get(item.songId);
      if (!song || song.archived) return [];
      return [
        {
          songId: item.songId,
          // The key last used there: the one played if that was recorded, else the planned one.
          plannedKey: item.actualKey ?? item.plannedKey ?? song.preferredKey,
          planNotes: item.planNotes,
        },
      ];
    }),
  };
}

// ---- Commands --------------------------------------------------------------------------------

/**
 * Create an event. With `copyFrom` its setlist starts as a copy of an earlier event's or of one
 * of the caller's playlists (BR-06.6): songs, order, keys and plan notes. Votes, what was played
 * and performance notes belong to the original and are not copied. All in one transaction.
 */
export async function createEvent(ctx: EventsCtx, input: CreateEventInput): Promise<EventRow> {
  const actor = requireActor(ctx.actor, OPS.create.role);
  const { timeZone } = await getBandProfile(ctx.db, actor.bandId);
  const startsAt = toLocal(input.startsAt, timeZone);
  const now = ctx.clock.now();
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const seed = input.copyFrom ? await loadSeed(ctx, db, actor, input.copyFrom) : null;
    const [row] = await db
      .insert(events)
      .values({
        bandId: actor.bandId,
        name: input.name,
        type: input.type,
        startsAt,
        venue: input.venue ?? null,
        description: input.description ?? null,
        createdBy: actor.userId,
        createdAt: now,
        updatedBy: actor.userId,
        updatedAt: now,
      })
      .returning();
    if (!row) throw new Error('event was not created');
    const copied = seed?.entries.length ?? 0;
    if (seed && copied > 0) {
      await db.insert(setlistItems).values(
        seed.entries.map((entry, index) => ({
          bandId: actor.bandId,
          eventId: row.id,
          songId: entry.songId,
          position: index + 1,
          plannedKey: entry.plannedKey,
          planNotes: entry.planNotes,
          createdBy: actor.userId,
          createdAt: now,
          updatedBy: actor.userId,
          updatedAt: now,
        })),
      );
    }
    const songs = `${copied} song${copied === 1 ? '' : 's'}`;
    await recordActivity(db, ctx.clock, actor, {
      verb: 'event.created',
      entityType: 'event',
      entityId: row.id,
      summary: (name) =>
        copied === 0
          ? `${name} created ${row.name}`
          : seed?.sourceName
            ? `${name} created ${row.name} with the setlist of ${seed.sourceName} (${songs})`
            : `${name} created ${row.name} with ${songs}`,
    });
    return row;
  });
}

export async function updateEvent(ctx: EventsCtx, input: UpdateEventInput): Promise<EventRow> {
  const actor = requireActor(ctx.actor, OPS.update.role);
  const { timeZone } = await getBandProfile(ctx.db, actor.bandId);
  const startsAt = toLocal(input.startsAt, timeZone);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    await loadEvent(db, actor.bandId, input.id);
    const [row] = await db
      .update(events)
      .set({
        name: input.name,
        type: input.type,
        startsAt,
        venue: input.venue ?? null,
        description: input.description ?? null,
        updatedBy: actor.userId,
        updatedAt: ctx.clock.now(),
      })
      .where(and(eq(events.bandId, actor.bandId), eq(events.id, input.id)))
      .returning();
    if (!row) throw new DomainError('NOT_FOUND', 'Event not found.');
    await recordActivity(db, ctx.clock, actor, {
      verb: 'event.updated',
      entityType: 'event',
      entityId: row.id,
      summary: (name) => `${name} updated ${row.name}`,
    });
    return row;
  });
}

export async function setEventStatus(
  ctx: EventsCtx,
  input: { id: string; status: EventStatus; markRemainingSkipped?: boolean },
): Promise<EventRow> {
  const actor = requireActor(ctx.actor, OPS.setStatus.role);
  const now = ctx.clock.now();
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    // Lock the event row so a status change and a concurrent setlist edit cannot interleave.
    const [current] = await db
      .select()
      .from(events)
      .where(and(eq(events.bandId, actor.bandId), eq(events.id, input.id)))
      .for('update');
    if (!current) throw new DomainError('NOT_FOUND', 'Event not found.');

    const skip = input.status === 'completed' && input.markRemainingSkipped === true;
    if (current.status === input.status && !skip) return current;
    if (current.archivedAt) {
      throw new DomainError('CONFLICT', 'This event is archived. Restore it before changing it.');
    }

    if (skip) {
      await db
        .update(setlistItems)
        .set({
          status: 'skipped',
          recordedBy: actor.userId,
          recordedAt: now,
          updatedBy: actor.userId,
          updatedAt: now,
        })
        .where(and(eq(setlistItems.eventId, input.id), eq(setlistItems.status, 'planned')));
    }
    const [row] = await db
      .update(events)
      .set({ status: input.status, updatedBy: actor.userId, updatedAt: now })
      .where(eq(events.id, input.id))
      .returning();
    if (!row) throw new DomainError('NOT_FOUND', 'Event not found.');
    if (current.status !== input.status) {
      await recordActivity(db, ctx.clock, actor, {
        verb: 'event.status_changed',
        entityType: 'event',
        entityId: row.id,
        summary: (name) => `${name} marked ${row.name} as ${input.status}`,
      });
    }
    return row;
  });
}

async function setArchived(ctx: EventsCtx, id: string, archive: boolean): Promise<EventRow> {
  const op = archive ? OPS.archive : OPS.restore;
  const actor = requireActor(ctx.actor, op.role);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const current = await loadEvent(db, actor.bandId, id);
    if ((current.archivedAt !== null) === archive) return current; // idempotent
    const now = ctx.clock.now();
    const [row] = await db
      .update(events)
      .set({ archivedAt: archive ? now : null, updatedBy: actor.userId, updatedAt: now })
      .where(eq(events.id, id))
      .returning();
    if (!row) throw new DomainError('NOT_FOUND', 'Event not found.');
    await recordActivity(db, ctx.clock, actor, {
      verb: archive ? 'event.archived' : 'event.restored',
      entityType: 'event',
      entityId: row.id,
      summary: (name) => `${name} ${archive ? 'archived' : 'restored'} ${row.name}`,
    });
    return row;
  });
}

export const archiveEvent = (ctx: EventsCtx, input: { id: string }) =>
  setArchived(ctx, input.id, true);
export const restoreEvent = (ctx: EventsCtx, input: { id: string }) =>
  setArchived(ctx, input.id, false);

// ---- Queries ---------------------------------------------------------------------------------

export async function listEvents(ctx: EventsCtx, input: ListEventsInput): Promise<EventList> {
  const actor = requireActor(ctx.actor, OPS.list.role);
  const statuses: EventStatus[] = input.archivedOnly
    ? [...EVENT_STATUSES]
    : input.scope === 'upcoming'
      ? ['planning']
      : ['completed', 'cancelled'];
  const conditions = [eq(events.bandId, actor.bandId), inArray(events.status, statuses)];
  if (input.archivedOnly) conditions.push(sql`${events.archivedAt} is not null`);
  else if (!input.includeArchived) conditions.push(sql`${events.archivedAt} is null`);

  const rows = await ctx.db
    .select()
    .from(events)
    .where(and(...conditions))
    .orderBy(
      input.scope === 'upcoming' && !input.archivedOnly
        ? asc(events.startsAt)
        : desc(events.startsAt),
      asc(events.id),
    )
    .limit(input.pageSize + 1)
    .offset((input.page - 1) * input.pageSize);
  const pageRows = rows.slice(0, input.pageSize);

  return {
    page: input.page,
    hasNext: rows.length > input.pageSize,
    items: await summarizeEvents(ctx.db, actor.bandId, pageRows),
  };
}

type EventRowType = typeof events.$inferSelect;

/** A few event rows with the size of their setlists, in one query. */
async function summarizeEvents(
  db: Db,
  bandId: string,
  rows: EventRowType[],
): Promise<EventSummary[]> {
  if (rows.length === 0) return [];
  const items = await db
    .select({ eventId: setlistItems.eventId })
    .from(setlistItems)
    .where(
      and(
        eq(setlistItems.bandId, bandId),
        inArray(
          setlistItems.eventId,
          rows.map((r) => r.id),
        ),
      ),
    );
  return rows.map((row) => {
    const mine = items.filter((i) => i.eventId === row.id);
    return {
      id: row.id,
      name: row.name,
      type: row.type,
      startsAt: row.startsAt,
      venue: row.venue,
      status: row.status,
      archived: row.archivedAt !== null,
      itemCount: mine.length,
    };
  });
}

// ---- Home (FR-10) ----------------------------------------------------------------------------

/** The soonest event still being planned that has not started yet, or `null`. */
export async function getNextEvent(ctx: EventsCtx): Promise<EventSummary | null> {
  const actor = requireActor(ctx.actor, OPS.list.role);
  const rows = await ctx.db
    .select()
    .from(events)
    .where(
      and(
        eq(events.bandId, actor.bandId),
        eq(events.status, 'planning'),
        sql`${events.archivedAt} is null`,
        gte(events.startsAt, ctx.clock.now()),
      ),
    )
    .orderBy(asc(events.startsAt), asc(events.id))
    .limit(1);
  return (await summarizeEvents(ctx.db, actor.bandId, rows))[0] ?? null;
}

/** Past events that were never marked completed or cancelled ("needs wrap-up"), newest first. */
export async function listNeedsWrapUp(ctx: EventsCtx, limit = 5): Promise<EventSummary[]> {
  const actor = requireActor(ctx.actor, OPS.list.role);
  const rows = await ctx.db
    .select()
    .from(events)
    .where(
      and(
        eq(events.bandId, actor.bandId),
        eq(events.status, 'planning'),
        sql`${events.archivedAt} is null`,
        lt(events.startsAt, ctx.clock.now()),
      ),
    )
    .orderBy(desc(events.startsAt), asc(events.id))
    .limit(limit);
  return summarizeEvents(ctx.db, actor.bandId, rows);
}

export interface RecentPerformance {
  itemId: string;
  song: SongBrief;
  eventId: string;
  eventName: string;
  playedAt: Date;
  actualKey: string | null;
}

/** The latest played songs across all events (never cancelled or archived ones), newest first. */
export async function listRecentPerformances(
  ctx: EventsCtx,
  limit = 8,
): Promise<RecentPerformance[]> {
  const actor = requireActor(ctx.actor, OPS.list.role);
  const rows = await ctx.db
    .select({
      itemId: setlistItems.id,
      songId: setlistItems.songId,
      actualKey: setlistItems.actualKey,
      eventId: events.id,
      eventName: events.name,
      playedAt: events.startsAt,
    })
    .from(setlistItems)
    .innerJoin(
      events,
      and(eq(events.bandId, setlistItems.bandId), eq(events.id, setlistItems.eventId)),
    )
    .where(
      and(
        eq(setlistItems.bandId, actor.bandId),
        eq(setlistItems.status, 'played'),
        ne(events.status, 'cancelled'),
        sql`${events.archivedAt} is null`,
      ),
    )
    .orderBy(desc(events.startsAt), desc(setlistItems.position))
    .limit(limit);
  const briefs = await getSongBriefs(
    ctx.db,
    actor.bandId,
    rows.map((r) => r.songId),
  );
  return rows.flatMap((r) => {
    const song = briefs.get(r.songId);
    return song ? [{ ...r, song }] : [];
  });
}

export async function getEvent(ctx: EventsCtx, input: { id: string }): Promise<EventDetail> {
  const actor: Actor = requireActor(ctx.actor, OPS.get.role);
  const row = await loadEvent(ctx.db, actor.bandId, input.id);
  const { timeZone } = await getBandProfile(ctx.db, actor.bandId);

  const items = await ctx.db
    .select()
    .from(setlistItems)
    .where(and(eq(setlistItems.bandId, actor.bandId), eq(setlistItems.eventId, row.id)))
    .orderBy(asc(setlistItems.position));
  const briefs = await getSongBriefs(
    ctx.db,
    actor.bandId,
    items.map((i) => i.songId),
  );

  // "Played before": performances of the same song in other events (BR-07.4).
  const songIds = [...new Set(items.map((i) => i.songId))];
  const played = songIds.length
    ? await ctx.db
        .select({
          songId: setlistItems.songId,
          count: sql<number>`count(*)::int`,
          last: sql<Date>`max(${events.startsAt})`,
        })
        .from(setlistItems)
        .innerJoin(
          events,
          and(eq(events.bandId, setlistItems.bandId), eq(events.id, setlistItems.eventId)),
        )
        .where(
          and(
            eq(setlistItems.bandId, actor.bandId),
            eq(setlistItems.status, 'played'),
            // Cancelled events never count (BR-09.2).
            ne(events.status, 'cancelled'),
            inArray(setlistItems.songId, songIds),
            sql`${setlistItems.eventId} <> ${row.id}`,
          ),
        )
        .groupBy(setlistItems.songId)
    : [];
  const playedBySong = new Map(played.map((p) => [p.songId, p]));

  const voteRows = items.length
    ? await ctx.db
        .select()
        .from(setlistItemVotes)
        .where(
          and(
            eq(setlistItemVotes.bandId, actor.bandId),
            inArray(
              setlistItemVotes.setlistItemId,
              items.map((i) => i.id),
            ),
          ),
        )
    : [];
  // Votes of since-deactivated members are kept but neither shown nor counted (BR-04.5).
  const activeMembers = (await listMembers(ctx))
    .filter((m) => m.active)
    .map((m) => ({ userId: m.userId, name: m.name }));
  const eventOpen = row.status === 'planning';

  const setlist: SetlistItemView[] = items.flatMap((item) => {
    const song = briefs.get(item.songId);
    if (!song) return [];
    const before = playedBySong.get(item.songId);
    return [
      {
        id: item.id,
        position: item.position,
        status: item.status,
        plannedKey: item.plannedKey,
        planNotes: item.planNotes,
        actualKey: item.actualKey,
        performanceNotes: item.performanceNotes,
        isUnplanned: item.isUnplanned,
        song,
        playedBefore: before ? { count: before.count, lastPlayedAt: new Date(before.last) } : null,
        votes: buildVoteSummary(
          activeMembers,
          voteRows.filter((v) => v.setlistItemId === item.id),
          actor.userId,
          eventOpen && item.status === 'planned',
        ),
      },
    ];
  });

  const names = await getUserSummaries(ctx.db, [row.createdBy, row.updatedBy]);
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    startsAt: row.startsAt,
    venue: row.venue,
    status: row.status,
    archived: row.archivedAt !== null,
    description: row.description,
    timeZone,
    startsAtInput: utcToZonedInput(row.startsAt, timeZone),
    createdByName: names.get(row.createdBy)?.name ?? 'Unknown',
    updatedByName: names.get(row.updatedBy)?.name ?? 'Unknown',
    updatedAt: row.updatedAt,
    itemCount: items.length,
    setlist,
    setLength: sumDurations(
      setlist.filter((item) => item.status !== 'skipped').map((item) => item.song.durationSeconds),
    ),
  };
}
