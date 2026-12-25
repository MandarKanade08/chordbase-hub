import { describe, expect, it } from 'vitest';
import { buildCalendar, calendarFileName, escapeText, foldLine, formatUtc } from './ics';

const base = {
  uid: '11111111-2222-3333-4444-555555555555@chordbase-hub',
  start: new Date('2026-12-12T13:30:00Z'),
  durationMinutes: 60,
  summary: 'Friday Jam',
  lastModified: new Date('2026-12-10T08:00:00Z'),
  stamp: new Date('2026-12-11T09:15:05Z'),
};

/** The file as a calendar reads it: folded lines joined again. */
const unfold = (file: string) => file.replace(/\r\n /g, '').split('\r\n');

describe('formatUtc', () => {
  it('writes the instant in UTC', () => {
    expect(formatUtc(new Date('2026-01-05T04:03:02Z'))).toBe('20260105T040302Z');
  });
});

describe('escapeText', () => {
  it('escapes what would end or split a value', () => {
    expect(escapeText('Room 4; bring cables, picks\\capo')).toBe(
      'Room 4\\; bring cables\\, picks\\\\capo',
    );
  });

  it('turns line breaks into \\n and drops other control characters', () => {
    expect(escapeText('one\r\ntwo\nthree\rfour')).toBe('one\\ntwo\\nthree\\nfour');
    expect(escapeText('a\u0000b\u0007c\u007fd')).toBe('abcd');
    // The other characters some programs take for a line end.
    expect(escapeText('a\u0085b\u2028c\u2029d')).toBe('abcd');
  });
});

describe('foldLine', () => {
  const bytes = (text: string) => new TextEncoder().encode(text).length;

  it('leaves a short line alone', () => {
    expect(foldLine('SUMMARY:Friday Jam')).toBe('SUMMARY:Friday Jam');
  });

  it('keeps every line within 75 bytes and loses nothing', () => {
    const line = `DESCRIPTION:${'x'.repeat(400)}`;
    const folded = foldLine(line);
    for (const part of folded.split('\r\n')) expect(bytes(part)).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, '')).toBe(line);
  });

  it('never cuts inside a character of another script', () => {
    const line = `SUMMARY:${'केसरिया तेरा इश्क़ है पिया '.repeat(8)}`;
    const folded = foldLine(line);
    for (const part of folded.split('\r\n')) {
      expect(bytes(part)).toBeLessThanOrEqual(75);
      // A cut inside a character would show as the replacement character after decoding.
      expect(new TextDecoder().decode(new TextEncoder().encode(part))).not.toContain('\ufffd');
    }
    expect(folded.replace(/\r\n /g, '')).toBe(line);
  });
});

describe('buildCalendar (BR-06.7)', () => {
  it('holds one event with its start, length and name', () => {
    const file = buildCalendar(base);
    expect(file.endsWith('\r\n')).toBe(true);
    expect(
      file
        .split('\r\n')
        .slice(0, -1)
        .every((line) => !line.includes('\n')),
    ).toBe(true);
    const lines = unfold(file);
    expect(lines.slice(0, 5)).toEqual([
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ChordBase Hub//Event//EN',
      'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
    ]);
    expect(lines).toContain('UID:11111111-2222-3333-4444-555555555555@chordbase-hub');
    expect(lines).toContain('DTSTAMP:20261211T091505Z');
    expect(lines).toContain('LAST-MODIFIED:20261210T080000Z');
    expect(lines).toContain('DTSTART:20261212T133000Z');
    expect(lines).toContain('DURATION:PT60M');
    expect(lines).toContain('SUMMARY:Friday Jam');
    expect(lines).toContain('STATUS:CONFIRMED');
    expect(lines.slice(-3)).toEqual(['END:VEVENT', 'END:VCALENDAR', '']);
    // Nothing optional was given, so nothing optional is written.
    expect(lines.some((l) => /^(LOCATION|DESCRIPTION|URL):/.test(l))).toBe(false);
  });

  it('adds place, description and link, and marks a cancelled event', () => {
    const lines = unfold(
      buildCalendar({
        ...base,
        location: 'Meeting room 4, 2nd floor',
        description: 'Bring capos.\n1. Hotel California',
        url: 'https://band.example/events/abc',
        cancelled: true,
        durationMinutes: 0.2,
      }),
    );
    expect(lines).toContain('LOCATION:Meeting room 4\\, 2nd floor');
    expect(lines).toContain('DESCRIPTION:Bring capos.\\n1. Hotel California');
    expect(lines).toContain('URL:https://band.example/events/abc');
    expect(lines).toContain('STATUS:CANCELLED');
    // Never a zero-length event.
    expect(lines).toContain('DURATION:PT1M');
  });

  it('cannot be broken into extra properties by the text of an event', () => {
    const lines = unfold(
      buildCalendar({ ...base, summary: 'Jam\r\nATTENDEE:mailto:someone@example.com' }),
    );
    expect(lines.some((l) => l.startsWith('ATTENDEE'))).toBe(false);
    expect(lines).toContain('SUMMARY:Jam\\nATTENDEE:mailto:someone@example.com');
  });
});

describe('calendarFileName', () => {
  it('makes a plain file name from the event name', () => {
    expect(calendarFileName('Friday Jam #3')).toBe('friday-jam-3.ics');
    expect(calendarFileName('  Café  Gig!  ')).toBe('cafe-gig.ics');
  });

  it('falls back for names without basic letters, and keeps long names short', () => {
    expect(calendarFileName('जैम')).toBe('event.ics');
    expect(calendarFileName('"; drop')).toBe('drop.ics');
    expect(calendarFileName('a'.repeat(200))).toBe(`${'a'.repeat(60)}.ics`);
  });
});
