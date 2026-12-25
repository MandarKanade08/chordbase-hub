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

/** One choice of "Start the setlist from": `value` is `event:<id>` or `playlist:<id>`. */
export interface CopyChoice {
  value: string;
  label: string;
}

/**
 * The create form's last field (BR-06.6): begin with the songs of an earlier event or of one of
 * the member's own playlists. Not part of the edit form: it only makes sense for a new event.
 */
export function copyFromField(choices: CopyChoice[], selected = ''): FieldSpec {
  return {
    name: 'copyFrom',
    label: 'Start the setlist from',
    type: 'select',
    required: false,
    defaultValue: choices.some((choice) => choice.value === selected) ? selected : '',
    options: [{ value: '', label: 'Nothing: an empty setlist' }, ...choices],
    hint: 'Copies the songs in their order, with their keys. From an event the note on each song comes along; the notes in your playlist stay private. Votes and what was played are not copied; archived songs are left out.',
  };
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
