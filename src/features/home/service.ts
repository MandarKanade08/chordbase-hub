import {
  getNextEvent,
  listNeedsWrapUp,
  listRecentPerformances,
  type EventSummary,
  type RecentPerformance,
} from '@/features/events';
import { getBandProfile } from '@/features/members';
import { listSongs, listSongsInputSchema, type SongListItem } from '@/features/songs';
import { requireActor, type Actor } from '@/lib/authz';
import type { Clock } from '@/lib/clock';
import type { Db } from '@/lib/db/types';
import { defineOperation } from '@/lib/operations';

export interface HomeCtx {
  db: Db;
  clock: Clock;
  actor: Actor | null;
}

export const OPS = {
  get: defineOperation({ name: 'home.get', role: 'member', fr: 'FR-10' }),
} as const;

export interface Home {
  timeZone: string;
  /** Soonest event still being planned that has not started yet. */
  nextEvent: EventSummary | null;
  /** The songs added most recently (at most 8). */
  recentlyAdded: SongListItem[];
  /** The last 8 performances. */
  recentlyPlayed: RecentPerformance[];
  /** Past events never marked completed or cancelled. */
  needsWrapUp: EventSummary[];
}

/**
 * Home answers three questions: what are we playing next, what is new in the Songbook, what did
 * we play recently (FR-10). Votes never appear here (BR-04.2).
 */
export async function getHome(ctx: HomeCtx): Promise<Home> {
  const actor = requireActor(ctx.actor, OPS.get.role);
  const [profile, nextEvent, recentlyAdded, recentlyPlayed, needsWrapUp] = await Promise.all([
    getBandProfile(ctx.db, actor.bandId),
    getNextEvent(ctx),
    listSongs(ctx, listSongsInputSchema.parse({ sort: 'recent', pageSize: 8 })),
    listRecentPerformances(ctx, 8),
    listNeedsWrapUp(ctx),
  ]);
  return {
    timeZone: profile.timeZone,
    nextEvent,
    recentlyAdded: recentlyAdded.items,
    recentlyPlayed,
    needsWrapUp,
  };
}
