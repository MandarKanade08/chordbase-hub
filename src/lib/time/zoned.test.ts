import { describe, expect, it } from 'vitest';
import { formatEventTime, utcToZonedInput, zonedToUtc } from './zoned';

describe('zonedToUtc', () => {
  it('converts wall-clock time in several zones', () => {
    expect(zonedToUtc('2026-12-12T19:00', 'UTC')?.toISOString()).toBe('2026-12-12T19:00:00.000Z');
    expect(zonedToUtc('2026-12-12T19:00', 'Europe/Berlin')?.toISOString()).toBe(
      '2026-12-12T18:00:00.000Z',
    );
    expect(zonedToUtc('2026-12-12T19:00', 'Asia/Kolkata')?.toISOString()).toBe(
      '2026-12-12T13:30:00.000Z',
    );
    expect(zonedToUtc('2026-12-12 19:00:30', 'America/New_York')?.toISOString()).toBe(
      '2026-12-13T00:00:30.000Z',
    );
  });

  it('follows daylight saving time', () => {
    // Berlin: UTC+1 in winter, UTC+2 in summer.
    expect(zonedToUtc('2026-07-01T20:00', 'Europe/Berlin')?.toISOString()).toBe(
      '2026-07-01T18:00:00.000Z',
    );
    // 2026-03-29 02:30 does not exist in Berlin (clocks jump 02:00 → 03:00): moves forward.
    expect(zonedToUtc('2026-03-29T02:30', 'Europe/Berlin')?.toISOString()).toBe(
      '2026-03-29T01:30:00.000Z',
    );
    // 2026-10-25 02:30 happens twice in Berlin: the later one (standard time) is taken.
    expect(zonedToUtc('2026-10-25T02:30', 'Europe/Berlin')?.toISOString()).toBe(
      '2026-10-25T01:30:00.000Z',
    );
  });

  it('rejects anything that is not a real date and time', () => {
    for (const bad of [
      '',
      'tomorrow',
      '2026-13-01T10:00',
      '2026-02-30T10:00',
      '2026-12-12T25:00',
      '2026-12-12',
    ]) {
      expect(zonedToUtc(bad, 'UTC'), bad).toBeNull();
    }
  });
});

describe('utcToZonedInput', () => {
  it('round-trips with zonedToUtc', () => {
    for (const zone of ['UTC', 'Europe/Berlin', 'Asia/Kolkata', 'America/New_York']) {
      const instant = new Date('2026-12-12T18:00:00Z');
      const text = utcToZonedInput(instant, zone);
      expect(zonedToUtc(text, zone)?.toISOString()).toBe(instant.toISOString());
    }
    expect(utcToZonedInput(new Date('2026-12-12T18:00:00Z'), 'Asia/Kolkata')).toBe(
      '2026-12-12T23:30',
    );
  });
});

describe('formatEventTime', () => {
  it('shows the date and time in the band zone', () => {
    expect(formatEventTime(new Date('2026-12-12T18:00:00Z'), 'Europe/Berlin')).toBe(
      'Sat, 12 Dec 2026, 19:00',
    );
    expect(formatEventTime(new Date('2026-12-12T18:00:00Z'), 'Asia/Kolkata')).toBe(
      'Sat, 12 Dec 2026, 23:30',
    );
  });
});

describe('daylight saving on both sides of UTC', () => {
  const iso = (local: string, zone: string) => zonedToUtc(local, zone)?.toISOString();

  it('moves a skipped time forward (clocks go forward)', () => {
    // New York, 8 March 2026: 02:00 to 03:00 does not exist. 02:30 becomes 03:30 EDT.
    expect(iso('2026-03-08T02:30', 'America/New_York')).toBe('2026-03-08T07:30:00.000Z');
    // Berlin, 29 March 2026: 02:30 becomes 03:30 CEST.
    expect(iso('2026-03-29T02:30', 'Europe/Berlin')).toBe('2026-03-29T01:30:00.000Z');
  });

  it('takes the later of a repeated time (clocks go back)', () => {
    // New York, 1 November 2026: 01:30 happens twice; the second one is 06:30 UTC.
    expect(iso('2026-11-01T01:30', 'America/New_York')).toBe('2026-11-01T06:30:00.000Z');
    // Berlin, 25 October 2026: 02:30 happens twice; the second one is 01:30 UTC.
    expect(iso('2026-10-25T02:30', 'Europe/Berlin')).toBe('2026-10-25T01:30:00.000Z');
  });

  it('is exact just before and after a change, and in zones without one', () => {
    expect(iso('2026-03-08T01:59', 'America/New_York')).toBe('2026-03-08T06:59:00.000Z');
    expect(iso('2026-03-08T03:00', 'America/New_York')).toBe('2026-03-08T07:00:00.000Z');
    expect(iso('2026-11-01T02:00', 'America/New_York')).toBe('2026-11-01T07:00:00.000Z');
    expect(iso('2026-06-15T19:00', 'Asia/Kolkata')).toBe('2026-06-15T13:30:00.000Z');
    expect(iso('2026-12-31T23:59', 'Pacific/Kiritimati')).toBe('2026-12-31T09:59:00.000Z');
  });
});
