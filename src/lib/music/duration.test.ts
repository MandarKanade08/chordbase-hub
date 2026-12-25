import { describe, expect, it } from 'vitest';
import {
  DURATION_MAX_SECONDS,
  describeTotal,
  formatClock,
  formatDuration,
  formatMinutes,
  parseDuration,
  sumDurations,
} from './duration';

describe('parseDuration (BR-03.13)', () => {
  it('reads minutes and seconds', () => {
    expect(parseDuration('3:45')).toBe(225);
    expect(parseDuration(' 0:30 ')).toBe(30);
    expect(parseDuration('12:05')).toBe(725);
    expect(parseDuration('120:00')).toBe(DURATION_MAX_SECONDS);
  });

  it('reads a bare number as minutes', () => {
    expect(parseDuration('4')).toBe(240);
    expect(parseDuration('0')).toBe(0);
  });

  it('reads hours, minutes and seconds', () => {
    expect(parseDuration('1:02:03')).toBe(3723);
  });

  it('refuses anything else', () => {
    for (const text of ['', 'abc', '3:5', '3:60', '3.45', '-1', '3:45:', '10:00:00', '1:2:3']) {
      expect(parseDuration(text), text).toBeNull();
    }
  });
});

describe('formatDuration', () => {
  it('writes minutes and seconds, and hours when needed', () => {
    expect(formatDuration(225)).toBe('3:45');
    expect(formatDuration(5)).toBe('0:05');
    expect(formatDuration(3723)).toBe('1:02:03');
    expect(formatDuration(-3)).toBe('0:00');
  });

  it('reads back what it wrote', () => {
    for (const seconds of [1, 59, 60, 225, 3599, 3600, 7200]) {
      expect(parseDuration(formatDuration(seconds))).toBe(seconds);
    }
  });
});

describe('formatClock', () => {
  it('always writes hours, minutes and seconds, as a spreadsheet reads a length of time', () => {
    expect(formatClock(225)).toBe('0:03:45');
    expect(formatClock(5)).toBe('0:00:05');
    expect(formatClock(3723)).toBe('1:02:03');
    expect(formatClock(7200)).toBe('2:00:00');
    expect(formatClock(-1)).toBe('0:00:00');
  });
});

describe('formatMinutes', () => {
  it('rounds to whole minutes and never says zero', () => {
    expect(formatMinutes(2040)).toBe('34 min');
    expect(formatMinutes(20)).toBe('1 min');
    expect(formatMinutes(3600)).toBe('1 h');
    expect(formatMinutes(3900)).toBe('1 h 5 min');
  });
});

describe('sumDurations and describeTotal (BR-07.8)', () => {
  it('adds what is known and counts what is not', () => {
    const total = sumDurations([240, null, 300, undefined, 0]);
    expect(total).toEqual({ seconds: 540, known: 2, unknown: 3 });
    expect(describeTotal(total)).toBe('over 9 min');
  });

  it('says only the total when every length is known', () => {
    expect(describeTotal(sumDurations([240, 300]))).toBe('9 min');
  });

  it('says nothing when no length is known', () => {
    expect(describeTotal(sumDurations([null, null]))).toBeNull();
    expect(describeTotal(sumDurations([]))).toBeNull();
  });
});
