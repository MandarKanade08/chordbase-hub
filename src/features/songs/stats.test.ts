import { describe, expect, it } from 'vitest';
import { computeSongStats } from './stats';

const play = (iso: string, actualKey: string | null, eventId = iso) => ({
  eventId,
  startsAt: new Date(`${iso}T19:00:00Z`),
  actualKey,
});

describe('last key when a song was played twice in one event', () => {
  it('is the key of the later place in the setlist, as in the Songbook list', () => {
    const startsAt = new Date('2026-01-10T19:00:00Z');
    const plays = [
      { eventId: 'e1', startsAt, actualKey: 'G', position: 2 },
      { eventId: 'e1', startsAt, actualKey: 'A', position: 7 },
    ];
    expect(computeSongStats(plays).lastKey).toBe('A');
    expect(computeSongStats([...plays].reverse()).lastKey).toBe('A');
    expect(computeSongStats(plays).keys).toEqual(['A', 'G']);
  });
});

describe('computeSongStats (AC-09.1)', () => {
  it('computes plays, last play, keys and the longest gap', () => {
    const stats = computeSongStats([
      play('2026-11-21', 'G'),
      play('2026-09-05', 'G'),
      play('2026-10-12', 'A'),
    ]);
    expect(stats).toMatchObject({
      timesPlayed: 3,
      eventsPlayed: 3,
      lastKey: 'G',
      keys: ['G', 'A'],
      longestGapDays: 40,
    });
    expect(stats.lastPlayedAt?.toISOString()).toBe('2026-11-21T19:00:00.000Z');
  });

  it('measures the largest gap between consecutive plays', () => {
    const stats = computeSongStats([
      play('2026-01-01', 'C'),
      play('2026-01-11', 'C'),
      play('2026-03-01', 'C'),
    ]);
    expect(stats.longestGapDays).toBe(49);
  });

  it('has no gap with fewer than two plays (BR-09.3) and nothing for a never-played song', () => {
    expect(computeSongStats([play('2026-01-01', 'C')]).longestGapDays).toBeNull();
    expect(computeSongStats([])).toEqual({
      timesPlayed: 0,
      eventsPlayed: 0,
      lastPlayedAt: null,
      lastKey: null,
      keys: [],
      longestGapDays: null,
    });
  });

  it('counts distinct events and ignores plays without a key in the key list', () => {
    const stats = computeSongStats([
      play('2026-01-01', null, 'same'),
      play('2026-02-01', 'D', 'same'),
    ]);
    expect(stats).toMatchObject({ timesPlayed: 2, eventsPlayed: 1, keys: ['D'], lastKey: 'D' });
  });

  it('shows the key of the latest play even when an earlier one had a key', () => {
    const stats = computeSongStats([play('2026-01-01', 'D'), play('2026-02-01', null)]);
    expect(stats.lastKey).toBeNull();
    expect(stats.keys).toEqual(['D']);
  });
});
