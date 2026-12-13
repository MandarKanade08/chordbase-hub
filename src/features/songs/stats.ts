// Derived performance statistics of one song (FR-09). Pure: the service feeds it the song's
// played setlist items (cancelled events already excluded); nothing here is stored (ADR-0006).

export interface Play {
  eventId: string;
  startsAt: Date;
  actualKey: string | null;
  /** Place in its event's setlist; decides which is "last" when a song was played twice in one event. */
  position?: number;
}

export interface SongStats {
  timesPlayed: number;
  /** Distinct events the song was played in. */
  eventsPlayed: number;
  lastPlayedAt: Date | null;
  lastKey: string | null;
  /** Keys played so far, most recent first, without repeats. */
  keys: string[];
  /** Largest number of whole days between consecutive plays; only with at least two plays. */
  longestGapDays: number | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function computeSongStats(plays: Play[]): SongStats {
  // Oldest first; within one event, by place in the setlist. The Songbook list orders the same way
  // (plays.ts), so both name the same "last key".
  const ordered = [...plays].sort(
    (a, b) => a.startsAt.getTime() - b.startsAt.getTime() || (a.position ?? 0) - (b.position ?? 0),
  );
  const newest = ordered.at(-1);

  const keys: string[] = [];
  for (const play of [...ordered].reverse()) {
    if (play.actualKey && !keys.includes(play.actualKey)) keys.push(play.actualKey);
  }

  let longest: number | null = null;
  for (let i = 1; i < ordered.length; i += 1) {
    const gap = Math.round(
      ((ordered[i]?.startsAt.getTime() ?? 0) - (ordered[i - 1]?.startsAt.getTime() ?? 0)) / DAY_MS,
    );
    if (longest === null || gap > longest) longest = gap;
  }

  return {
    timesPlayed: ordered.length,
    eventsPlayed: new Set(ordered.map((p) => p.eventId)).size,
    lastPlayedAt: newest?.startsAt ?? null,
    lastKey: newest?.actualKey ?? null,
    keys,
    longestGapDays: longest,
  };
}
