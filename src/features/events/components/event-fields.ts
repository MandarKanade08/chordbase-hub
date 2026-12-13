import type { FieldSpec } from '@/components/forms/action-form';
import { EVENT_TYPES, type EventType } from '../validation';

export const TYPE_LABELS: Record<EventType, string> = {
  rehearsal: 'Rehearsal',
  jam: 'Jam',
  gig: 'Gig',
  private: 'Private',
  other: 'Other',
};

export const STATUS_LABELS = {
  planning: 'Upcoming',
  completed: 'Done',
  cancelled: 'Cancelled',
} as const;

interface EventFormValues {
  name?: string;
  type?: EventType;
  startsAtInput?: string;
  venue?: string | null;
  description?: string | null;
}

/** Fields shared by "Create an event" and "Edit event". */
export function eventFields(timeZone: string, event?: EventFormValues): FieldSpec[] {
  return [
    { name: 'name', label: 'Name', defaultValue: event?.name },
    {
      name: 'type',
      label: 'Type',
      type: 'select',
      options: EVENT_TYPES.map((value) => ({ value, label: TYPE_LABELS[value] })),
      defaultValue: event?.type ?? 'rehearsal',
    },
    {
      name: 'startsAt',
      label: 'Date and time',
      type: 'datetime-local',
      defaultValue: event?.startsAtInput,
      hint: `In your band's time zone (${timeZone}).`,
    },
    { name: 'venue', label: 'Venue', defaultValue: event?.venue ?? undefined, required: false },
    {
      name: 'description',
      label: 'Description',
      type: 'textarea',
      defaultValue: event?.description ?? undefined,
      required: false,
    },
  ];
}
