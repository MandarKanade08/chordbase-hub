import { StatusDot, type Tone } from '@/components/ui/status-dot';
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

/** "8 songs", or "No songs yet". */
export function setlistSummary(event: { itemCount: number }): string {
  if (event.itemCount === 0) return 'No songs yet';
  return `${event.itemCount} song${event.itemCount === 1 ? '' : 's'}`;
}
