import { ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/action-form';
import { SegmentedForm } from '@/components/forms/segmented-form';
import { PageHeader, Section } from '@/components/layout/page-header';
import { Tabs } from '@/components/ui/tabs';
import { getEnv } from '@/config/env';
import { getEvent } from '@/features/events';
import {
  archiveEventAction,
  restoreEventAction,
  setEventStatusAction,
  updateEventAction,
} from '@/features/events/actions';
import { AddToEvent } from '@/features/events/components/add-to-event';
import { eventFields, STATUS_LABELS, TYPE_LABELS } from '@/features/events/components/event-fields';
import { EventStatusBadge, setlistSummary } from '@/features/events/components/event-status-badge';
import { EventTools } from '@/features/events/components/event-tools';
import { RecordView } from '@/features/events/components/record-view';
import { SetlistView } from '@/features/events/components/setlist-view';
import { setlistText } from '@/features/events/share';
import { getServiceCtx, requireMember } from '@/features/members';
import { DomainError } from '@/lib/result';
import { formatEventTime } from '@/lib/time/zoned';

export const metadata: Metadata = { title: 'Event' };
export const dynamic = 'force-dynamic';

const STATUSES = ['planning', 'completed', 'cancelled'] as const;

async function loadEvent(id: string) {
  try {
    return await getEvent(await getServiceCtx(), { id });
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') notFound();
    throw error;
  }
}

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mode?: string | string[] }>;
}) {
  const { id } = await params;
  const { mode: rawMode } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { actor } = await requireMember();
  const event = await loadEvent(id);
  const isAdmin = actor.role === 'admin';
  const plannedCount = event.setlist.filter((i) => i.status === 'planned').length;
  const editable = !event.archived && event.status !== 'cancelled';
  // Plan or Record (FR-08): Record is the default once the event's date has passed.
  const requested = Array.isArray(rawMode) ? rawMode[0] : rawMode;
  const mode: 'plan' | 'record' =
    requested === 'plan' || requested === 'record'
      ? requested
      : event.startsAt.getTime() < (await getServiceCtx()).clock.now().getTime()
        ? 'record'
        : 'plan';
  const recording = mode === 'record' && editable;
  // The setlist as text for the group chat, with the address of this page (BR-06.7).
  const shareText = setlistText(event, new URL(`/events/${event.id}`, getEnv().APP_URL).toString());

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <PageHeader
          back={{ href: '/events', label: 'Events' }}
          title={event.name}
          badge={<EventStatusBadge status={event.status} />}
          description={[
            TYPE_LABELS[event.type],
            formatEventTime(event.startsAt, event.timeZone),
            event.venue,
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        {event.description && <p className="text-sm whitespace-pre-wrap">{event.description}</p>}
        <EventTools
          eventId={event.id}
          eventName={event.name}
          text={shareText}
          hasSongs={event.setlist.length > 0}
        />
        {event.archived && (
          <p className="rounded-lg bg-muted px-4 py-3 text-sm">
            This event is archived. Restore it to change the setlist.
          </p>
        )}
        {!event.archived && event.status === 'cancelled' && (
          <p className="rounded-lg bg-muted px-4 py-3 text-sm">
            This event is cancelled, so its setlist is frozen. Change the status below to reopen it.
          </p>
        )}
      </div>

      <section aria-labelledby="setlist" className="space-y-4">
        {editable ? (
          <>
            <h2 id="setlist" className="sr-only">
              Setlist
            </h2>
            <Tabs
              label="Plan or record"
              aside={setlistSummary(event)}
              items={(['plan', 'record'] as const).map((m) => ({
                href: `/events/${event.id}?mode=${m}`,
                label: m === 'plan' ? 'Plan' : 'Record',
                active: mode === m,
              }))}
            />
          </>
        ) : (
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="setlist" className="eyebrow">
              Setlist
            </h2>
            <p className="text-sm text-muted-foreground">{setlistSummary(event)}</p>
          </div>
        )}

        {recording ? (
          <RecordView eventId={event.id} eventName={event.name} items={event.setlist} />
        ) : (
          <SetlistView
            key={event.setlist.map((i) => i.id).join(',')}
            eventId={event.id}
            eventName={event.name}
            items={event.setlist}
            timeZone={event.timeZone}
            canReorder={editable}
          />
        )}

        {editable && (
          <AddToEvent
            key={mode}
            eventId={event.id}
            isAdmin={isAdmin}
            unplanned={recording}
            defaultOpen={event.setlist.length === 0}
          />
        )}
      </section>

      <Section title="Status" id="status">
        <div className="space-y-3">
          <SegmentedForm
            action={setEventStatusAction}
            hidden={{ id: event.id }}
            name="status"
            label="Event status"
            current={event.status}
            options={STATUSES.map((status) => ({ value: status, label: STATUS_LABELS[status] }))}
          />
          {plannedCount > 0 && event.status !== 'completed' && (
            <ActionForm
              inline
              variant="outline"
              action={setEventStatusAction}
              hidden={{ id: event.id, status: 'completed', markRemainingSkipped: 'true' }}
              submitLabel="Complete and skip remaining songs"
              pendingLabel="Completing…"
              confirm={{
                message: `Mark ${plannedCount} planned song${plannedCount === 1 ? '' : 's'} as skipped and complete the event?`,
                label: 'Complete',
              }}
            />
          )}
        </div>
      </Section>

      <div className="border-t border-border">
        <details className="group border-b border-border">
          <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 text-sm font-medium">
            Edit event details
            <ChevronRight
              aria-hidden
              className="size-4 text-muted-foreground transition-transform group-open:rotate-90"
            />
          </summary>
          <div className="max-w-md space-y-4 pt-2 pb-6">
            <ActionForm
              action={updateEventAction}
              hidden={{ id: event.id }}
              fields={eventFields(event.timeZone, event)}
              submitLabel="Save"
              pendingLabel="Saving…"
            />
            <p className="text-xs text-muted-foreground">
              Created by {event.createdByName}. Last changed by {event.updatedByName}.
            </p>
          </div>
        </details>

        {isAdmin && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
            <p className="text-sm text-muted-foreground">
              {event.archived
                ? 'Restoring puts the event back in the lists.'
                : 'Archiving hides the event from lists. Its history stays.'}
            </p>
            {event.archived ? (
              <ActionForm
                inline
                variant="outline"
                action={restoreEventAction}
                hidden={{ id: event.id }}
                submitLabel="Restore event"
              />
            ) : (
              <ActionForm
                inline
                variant="danger"
                action={archiveEventAction}
                hidden={{ id: event.id }}
                submitLabel="Archive event"
                confirm={{ message: 'Archive this event?', label: 'Archive' }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
