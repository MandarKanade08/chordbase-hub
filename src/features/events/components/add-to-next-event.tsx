'use client';

import { Check, ListPlus } from 'lucide-react';
import Link from 'next/link';
import { useActionState } from 'react';
import { INITIAL_FORM_STATE } from '@/lib/form-state';
import { cn } from '@/lib/utils';
import { addExistingSongToEventAction } from '../actions';

const control =
  'inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50 md:min-h-9 md:min-w-9';

/**
 * One tap on a song row puts the song at the end of the next event's setlist (FR-07), so a setlist
 * can be built while browsing the Songbook. A song that is already there shows a tick that leads
 * to the event instead, which also prevents adding it twice by accident.
 */
export function AddToNextEvent({
  songId,
  songTitle,
  event,
  inSetlist,
}: {
  songId: string;
  songTitle: string;
  event: { id: string; name: string };
  /** The song is already in that event's setlist. */
  inSetlist: boolean;
}) {
  const [state, action, pending] = useActionState(addExistingSongToEventAction, INITIAL_FORM_STATE);

  if (inSetlist || state.notice) {
    return (
      <Link
        href={`/events/${event.id}`}
        title={`In the setlist of ${event.name}`}
        className={cn(control, 'text-ok hover:text-ok')}
      >
        <Check aria-hidden className="size-4" />
        <span className="sr-only">
          {songTitle} is in the setlist of {event.name}. Open the event.
        </span>
        {state.notice && (
          <span role="status" className="sr-only">
            {state.notice}
          </span>
        )}
      </Link>
    );
  }

  return (
    <form action={action}>
      <input type="hidden" name="eventId" value={event.id} />
      <input type="hidden" name="songId" value={songId} />
      <button
        type="submit"
        disabled={pending}
        title={state.error ?? `Add to ${event.name}`}
        aria-label={`Add ${songTitle} to the setlist of ${event.name}`}
        className={cn(control, state.error && 'text-danger')}
      >
        <ListPlus aria-hidden className="size-4" />
      </button>
      {state.error && (
        <span role="alert" className="sr-only">
          {state.error}
        </span>
      )}
    </form>
  );
}
