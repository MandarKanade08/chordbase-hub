import { sql, type SQL } from 'drizzle-orm';
import type { Db } from '@/lib/db/types';
import { computeSongStats, type SongStats } from './stats';

// Play history is derived from `setlist_items` (status played) joined to `events` (ADR-0006,
// BR-09.1). Those tables belong to the events feature, which already depends on songs, so this
// file reads them with plain SQL instead of importing events (ADR-0007: no import cycles). The
// column names are covered by the tests in `songs/service.test.ts`.
// Cancelled events never count (BR-09.2).

/** The played items of the song in the outer `songs` row; a correlated sub-select source. */
const PLAYED_OF_OUTER_SONG = sql`
  from setlist_items si
  join events e on e.band_id = si.band_id and e.id = si.event_id
  where si.band_id = "songs"."band_id" and si.song_id = "songs"."id"
    and si.status = 'played' and e.status <> 'cancelled'`;

/** SQL expressions over the `songs` table, for the Songbook list: one query, no N+1 (BR-09.4). */
export const playExpressions = {
  timesPlayed: sql<number>`(select count(*)::int ${PLAYED_OF_OUTER_SONG})`,
  lastPlayedAt: sql<string | null>`(select max(e.starts_at) ${PLAYED_OF_OUTER_SONG})`,
  lastKey: sql<
    string | null
  >`(select si.actual_key ${PLAYED_OF_OUTER_SONG} order by e.starts_at desc, si.position desc limit 1)`,
};

export interface PlayFilters {
  neverPlayed?: boolean;
  /** Songs whose latest play is older than this many days (never-played songs are not included). */
  notPlayedDays?: number;
}

/**
 * The play-history conditions of the Songbook filters. "Never played" and "not played in N days"
 * add up (a song matching either is shown); with neither, there is no condition (AC-03.5).
 */
export function playFilterCondition(filters: PlayFilters, now: Date): SQL | undefined {
  const parts: SQL[] = [];
  if (filters.neverPlayed) parts.push(sql`${playExpressions.timesPlayed} = 0`);
  if (filters.notPlayedDays !== undefined) {
    const cutoff = new Date(now.getTime() - filters.notPlayedDays * 24 * 60 * 60 * 1000);
    parts.push(sql`${playExpressions.lastPlayedAt} < ${cutoff.toISOString()}::timestamptz`);
  }
  if (parts.length === 0) return undefined;
  return parts.length === 1 ? parts[0] : sql`(${parts[0]} or ${parts[1]})`;
}

export interface PlayRecord {
  itemId: string;
  eventId: string;
  eventName: string;
  startsAt: Date;
  plannedKey: string | null;
  actualKey: string | null;
  notes: string | null;
  unplanned: boolean;
}

interface PlayRow {
  item_id: string;
  event_id: string;
  event_name: string;
  starts_at: string | Date;
  planned_key: string | null;
  actual_key: string | null;
  performance_notes: string | null;
  is_unplanned: boolean;
  position: number;
}

export interface SongHistory {
  stats: SongStats;
  /** Newest first. */
  plays: PlayRecord[];
}

export async function loadSongHistory(
  db: Db,
  bandId: string,
  songId: string,
): Promise<SongHistory> {
  const result = (await db.execute(sql`
    select si.id as item_id, e.id as event_id, e.name as event_name, e.starts_at,
           si.planned_key, si.actual_key, si.performance_notes, si.is_unplanned, si.position
    from setlist_items si
    join events e on e.band_id = si.band_id and e.id = si.event_id
    where si.band_id = ${bandId} and si.song_id = ${songId}
      and si.status = 'played' and e.status <> 'cancelled'
    order by e.starts_at desc, si.position desc`)) as unknown as { rows: PlayRow[] };
  const plays = result.rows.map((r) => ({
    itemId: r.item_id,
    eventId: r.event_id,
    eventName: r.event_name,
    startsAt: new Date(r.starts_at),
    plannedKey: r.planned_key,
    actualKey: r.actual_key,
    notes: r.performance_notes,
    unplanned: r.is_unplanned,
    position: Number(r.position),
  }));
  return { stats: computeSongStats(plays), plays };
}
