import type { Metadata } from 'next';
import { ActionForm } from '@/components/forms/action-form';
import { PageHeader } from '@/components/layout/page-header';
import { getEvent, listEvents, type EventSummary } from '@/features/events';
import { createEventAction } from '@/features/events/actions';
import {
  copyFromField,
  eventFields,
  type CopyChoice,
} from '@/features/events/components/event-fields';
import { listEventsInputSchema } from '@/features/events/validation';
import { getBandProfile, getServiceCtx, requireMember } from '@/features/members';
import { listPlaylists } from '@/features/playlists';
import { DomainError } from '@/lib/result';

export const metadata: Metadata = { title: 'Create an event' };
export const dynamic = 'force-dynamic';

/** How many earlier events the "Start the setlist from" list offers, newest first. */
const RECENT_EVENTS = 20;
const SOURCE = /^(event|playlist):[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const songs = (n: number) => `${n} song${n === 1 ? '' : 's'}`;

export default async function CreateEventPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { actor } = await requireMember();
  const { from: rawFrom } = await searchParams;
  const ctx = await getServiceCtx();
  // "Use this setlist again" on an event and "Create an event from this playlist" arrive here
  // with the list already chosen. Anything that is not such a value is ignored.
  const asked = (Array.isArray(rawFrom) ? rawFrom[0] : rawFrom) ?? '';
  const from = SOURCE.test(asked) ? asked.toLowerCase() : '';

  const [band, upcoming, past, playlists] = await Promise.all([
    getBandProfile(ctx.db, actor.bandId),
    listEvents(ctx, listEventsInputSchema.parse({ scope: 'upcoming', pageSize: RECENT_EVENTS })),
    listEvents(ctx, listEventsInputSchema.parse({ scope: 'past', pageSize: RECENT_EVENTS })),
    // The member's own playlists only: the service never answers for anyone else's (ADR-0024).
    listPlaylists(ctx),
  ]);

  const day = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: band.timeZone });
  const eventChoice = (event: Pick<EventSummary, 'id' | 'name' | 'startsAt' | 'itemCount'>) => ({
    value: `event:${event.id}`,
    label: `${event.name} · ${day.format(event.startsAt)} · ${songs(event.itemCount)}`,
  });
  const choices: CopyChoice[] = [...upcoming.items, ...past.items]
    .filter((event) => event.itemCount > 0)
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
    .slice(0, RECENT_EVENTS)
    .map(eventChoice);
  // An older event than the list reaches, chosen on its own page: offered as well.
  if (from.startsWith('event:') && !choices.some((choice) => choice.value === from)) {
    try {
      const event = await getEvent(ctx, { id: from.slice('event:'.length) });
      choices.unshift(eventChoice(event));
    } catch (error) {
      // Gone, or not this band's: the form simply starts with an empty setlist.
      if (!(error instanceof DomainError && error.code === 'NOT_FOUND')) throw error;
    }
  }
  for (const playlist of playlists) {
    if (playlist.songCount === 0) continue;
    choices.push({
      value: `playlist:${playlist.id}`,
      label: `My playlist: ${playlist.name} · ${songs(playlist.songCount)}`,
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: '/events', label: 'Events' }}
        title="Create an event"
        description="Name and date are enough. You add songs on the next page."
      />
      <ActionForm
        className="max-w-md"
        action={createEventAction}
        fields={[
          ...eventFields(band.timeZone),
          // Only offered when there is something to start from.
          ...(choices.length > 0 ? [copyFromField(choices, from)] : []),
        ]}
        submitLabel="Create event"
        pendingLabel="Creating…"
      />
    </div>
  );
}
