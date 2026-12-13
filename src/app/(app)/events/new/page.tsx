import type { Metadata } from 'next';
import { ActionForm } from '@/components/forms/action-form';
import { PageHeader } from '@/components/layout/page-header';
import { createEventAction } from '@/features/events/actions';
import { eventFields } from '@/features/events/components/event-fields';
import { getBandProfile, getServiceCtx, requireMember } from '@/features/members';

export const metadata: Metadata = { title: 'Create an event' };
export const dynamic = 'force-dynamic';

export default async function CreateEventPage() {
  const { actor } = await requireMember();
  const band = await getBandProfile((await getServiceCtx()).db, actor.bandId);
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
        fields={eventFields(band.timeZone)}
        submitLabel="Create event"
        pendingLabel="Creating…"
      />
    </div>
  );
}
