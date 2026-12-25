import { buildCalendar, type CalendarEvent } from '@/lib/calendar/ics';
import { describeTotal } from '@/lib/music/duration';
import { formatEventTime } from '@/lib/time/zoned';
import type { EventDetail } from './service';

// Taking an event out of the app (BR-06.7): its setlist as plain text for the band's group chat,
// and the event as a calendar file. Pure functions over what `getEvent` already returned, so
// nothing here can show a member more than the event page does.

type Shareable = Pick<
  EventDetail,
  | 'id'
  | 'name'
  | 'startsAt'
  | 'timeZone'
  | 'venue'
  | 'description'
  | 'status'
  | 'updatedAt'
  | 'setlist'
  | 'setLength'
>;

/** `1. Hotel California (Eagles) · Bm`: the songs in order, without those marked skipped. */
export function setlistLines(event: Pick<Shareable, 'setlist'>): string[] {
  return event.setlist
    .filter((item) => item.status !== 'skipped')
    .map((item, index) => {
      const artist = item.song.artist ? ` (${item.song.artist})` : '';
      // What was played wins over what was planned, once it is known.
      const key = item.actualKey ?? item.plannedKey;
      return `${index + 1}. ${item.song.title}${artist}${key ? ` · ${key}` : ''}`;
    });
}

/** `3 songs · 14 min`, the same words as on the event page. */
function countLine(event: Pick<Shareable, 'setLength'>, songs: number): string {
  const total = describeTotal(event.setLength);
  return `${songs} song${songs === 1 ? '' : 's'}${total ? ` · ${total}` : ''}`;
}

/**
 * The setlist as text to paste into a chat: name, when and where, the songs, how many and how
 * long, and the address of the event. Plain text only; no markup a chat would show as symbols.
 */
export function setlistText(event: Shareable, url: string): string {
  const lines = setlistLines(event);
  const when = [formatEventTime(event.startsAt, event.timeZone), event.venue]
    .filter(Boolean)
    .join(' · ');
  return [
    event.status === 'cancelled' ? `${event.name} (cancelled)` : event.name,
    when,
    '',
    ...(lines.length > 0 ? lines : ['No songs yet.']),
    '',
    ...(lines.length > 0 ? [countLine(event, lines.length)] : []),
    url,
  ].join('\n');
}

/** How long a calendar entry is: the app stores when an event starts, not when it ends. */
export const CALENDAR_MINUTES = 60;

/** The event as a calendar file (see `lib/calendar/ics`). `now` stamps the file. */
export function eventCalendar(event: Shareable, url: string, now: Date): string {
  const lines = setlistLines(event);
  const description = [
    event.description,
    lines.length > 0 ? ['Setlist:', ...lines, countLine(event, lines.length)].join('\n') : null,
    url,
  ]
    .filter(Boolean)
    .join('\n\n');
  const calendarEvent: CalendarEvent = {
    uid: `${event.id}@chordbase-hub`,
    start: event.startsAt,
    durationMinutes: CALENDAR_MINUTES,
    summary: event.name,
    location: event.venue,
    description,
    url,
    cancelled: event.status === 'cancelled',
    lastModified: event.updatedAt,
    stamp: now,
  };
  return buildCalendar(calendarEvent);
}
