import { and, desc, eq, like, or, type SQL } from 'drizzle-orm';
import { activityEvents } from '@/lib/activity/schema';
import { requireActor, type Actor } from '@/lib/authz';
import type { Clock } from '@/lib/clock';
import type { Db } from '@/lib/db/types';
import { defineOperation } from '@/lib/operations';
import type { ActivityArea, ListActivityInput } from './validation';

// The activity log, read (FR-13, ADR-0027). Every change to the band's data has been written to
// `activity_events` since the first release, in the same transaction as the change; this is the
// page that shows it. Admins only: the log names who voted how, who downloaded a backup and who
// changed a role, which is for whoever looks after the band, not for a feed.
//
// Read only. Nothing here writes, and a member's personal playlists never appear, because
// nothing about them is ever logged (ADR-0024).

export interface ActivityCtx {
  db: Db;
  clock: Clock;
  actor: Actor | null;
}

export const OPS = {
  list: defineOperation({ name: 'activity.list', role: 'admin', fr: 'FR-13' }),
} as const;

/** The first part of a verb (`song.added` → `song`) decides which area an entry belongs to. */
const AREA_VERBS: Record<Exclude<ActivityArea, 'all'>, readonly string[]> = {
  songs: ['song'],
  events: ['event', 'setlist', 'performance'],
  votes: ['vote'],
  members: ['member'],
  settings: ['band', 'settings', 'export'],
};

export interface ActivityEntry {
  id: string;
  /** e.g. `song.added`. */
  verb: string;
  /** The sentence written when it happened, e.g. "Ada added Hotel California". */
  summary: string;
  at: Date;
  /** What the entry is about, where it has a page of its own. */
  entityType: string;
  entityId: string | null;
}

export interface ActivityList {
  items: ActivityEntry[];
  page: number;
  hasNext: boolean;
}

/** The band's activity, newest first. Admin only; never another band's. */
export async function listActivity(
  ctx: ActivityCtx,
  input: ListActivityInput,
): Promise<ActivityList> {
  const actor = requireActor(ctx.actor, OPS.list.role);
  const conditions: SQL[] = [eq(activityEvents.bandId, actor.bandId)];
  if (input.area !== 'all') {
    // The prefixes are fixed words from this file, never text from the request.
    const verbs = or(...AREA_VERBS[input.area].map((v) => like(activityEvents.verb, `${v}.%`)));
    if (verbs) conditions.push(verbs);
  }
  const rows = await ctx.db
    .select({
      id: activityEvents.id,
      verb: activityEvents.verb,
      summary: activityEvents.summary,
      at: activityEvents.createdAt,
      entityType: activityEvents.entityType,
      entityId: activityEvents.entityId,
    })
    .from(activityEvents)
    .where(and(...conditions))
    // Several entries can share an instant (one action, several rows): the id settles the order,
    // so a page never repeats or skips one.
    .orderBy(desc(activityEvents.createdAt), desc(activityEvents.id))
    .limit(input.pageSize + 1)
    .offset((input.page - 1) * input.pageSize);
  return {
    items: rows.slice(0, input.pageSize),
    page: input.page,
    hasNext: rows.length > input.pageSize,
  };
}
