// A calendar file (iCalendar, RFC 5545) for one event, so a member can put a rehearsal into the
// calendar they already use (BR-06.7). Written by hand: one event needs a dozen lines, and a
// library would be a dependency to vet for that (ADR-0018). Pure functions.

export interface CalendarEvent {
  /** Stable across downloads, so a calendar can recognise the same event again. */
  uid: string;
  start: Date;
  /** The app stores no end time, so the caller chooses a length. */
  durationMinutes: number;
  summary: string;
  location?: string | null;
  description?: string | null;
  url?: string | null;
  cancelled?: boolean;
  /** When the event was last changed. */
  lastModified: Date;
  /** When this file is made. */
  stamp: Date;
}

const two = (n: number) => String(n).padStart(2, '0');

/** `20261212T190000Z`: the instant in UTC, which every calendar turns into its own zone. */
export function formatUtc(instant: Date): string {
  return (
    `${instant.getUTCFullYear()}${two(instant.getUTCMonth() + 1)}${two(instant.getUTCDate())}` +
    `T${two(instant.getUTCHours())}${two(instant.getUTCMinutes())}${two(instant.getUTCSeconds())}Z`
  );
}

/**
 * Text as a property value: backslash, semicolon and comma are escaped and a line break becomes
 * `\n`. Other control characters are dropped, as they could start a property of their own; so
 * are the three other characters some programs take for a line end (NEL, line and paragraph
 * separator).
 */
export function escapeText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u0085\u2028\u2029]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

const encoder = new TextEncoder();
const MAX_OCTETS = 75;

/**
 * Fold a content line: at most 75 bytes on a line, continued on the next one after a single
 * space. Counted in bytes of UTF-8 and never cut inside a character, so names in any script
 * survive.
 */
export function foldLine(line: string): string {
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    // A continuation line starts with a space, which counts towards its 75 bytes.
    const limit = parts.length === 0 ? MAX_OCTETS : MAX_OCTETS - 1;
    if (size + bytes > limit) {
      parts.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

/** The whole file: one calendar holding one event. Lines end with CR LF, as the format requires. */
export function buildCalendar(event: CalendarEvent): string {
  const minutes = Math.max(1, Math.round(event.durationMinutes));
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ChordBase Hub//Event//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${escapeText(event.uid)}`,
    `DTSTAMP:${formatUtc(event.stamp)}`,
    `LAST-MODIFIED:${formatUtc(event.lastModified)}`,
    `DTSTART:${formatUtc(event.start)}`,
    `DURATION:PT${minutes}M`,
    `SUMMARY:${escapeText(event.summary)}`,
    event.location ? `LOCATION:${escapeText(event.location)}` : null,
    event.description ? `DESCRIPTION:${escapeText(event.description)}` : null,
    event.url ? `URL:${event.url}` : null,
    `STATUS:${event.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines
    .filter((line): line is string => line !== null)
    .map(foldLine)
    .join('\r\n')}\r\n`;
}

/**
 * A file name from an event's name: `Friday Jam #3` → `friday-jam-3.ics`. Letters and digits of
 * the basic alphabet only, because the name travels in an HTTP header; a name in another script
 * gives `event.ics`.
 */
export function calendarFileName(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return `${base || 'event'}.ics`;
}
