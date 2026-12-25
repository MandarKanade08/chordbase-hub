import { StatusDot, type Tone } from '@/components/ui/status-dot';
import { describeTotal, type DurationTotal } from '@/lib/music/duration';
import type { EventStatus } from '../validation';
import { STATUS_LABELS } from './event-fields';

const TONES: Record<EventStatus, Tone> = {
  planning: 'neutral',
  completed: 'ok',
  cancelled: 'danger',
};

export function EventStatusBadge({ status }: { status: EventStatus }) {
  return <StatusDot tone={TONES[status]}>{STATUS_LABELS[status]}</StatusDot>;
}

/**
 * "8 songs", or "No songs yet". Where the lengths of the songs are known (the event page) the
 * total follows: "8 songs · 34 min", or "over 34 min" while some songs have no length (BR-07.8).
 */
export function setlistSummary(event: { itemCount: number; setLength?: DurationTotal }): string {
  if (event.itemCount === 0) return 'No songs yet';
  const songs = `${event.itemCount} song${event.itemCount === 1 ? '' : 's'}`;
  const total = event.setLength ? describeTotal(event.setLength) : null;
  return total ? `${songs} · ${total}` : songs;
}
