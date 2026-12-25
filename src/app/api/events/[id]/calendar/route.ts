import { getEnv } from '@/config/env';
import { getEvent } from '@/features/events';
import { eventCalendar } from '@/features/events/share';
import { getServiceCtx } from '@/features/members';
import { statusFor } from '@/lib/backup/http';
import { calendarFileName } from '@/lib/calendar/ics';
import { logUnexpected } from '@/lib/log';

// "Add to calendar" on an event (BR-06.7): the event as an iCalendar file. Members only: the
// service reads the event for the signed-in member's band and answers "not found" for any other.
// Made on request, never stored or cached.
export const dynamic = 'force-dynamic';

const EVENT_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const headers = { 'Cache-Control': 'no-store' };
  // Text that is not an id never reaches the database.
  if (!EVENT_ID.test(id)) {
    return Response.json({ error: 'Event not found.' }, { status: 404, headers });
  }
  const ctx = await getServiceCtx();
  try {
    const event = await getEvent(ctx, { id });
    const url = new URL(`/events/${event.id}`, getEnv().APP_URL).toString();
    return new Response(eventCalendar(event, url, ctx.clock.now()), {
      headers: {
        ...headers,
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="${calendarFileName(event.name)}"`,
      },
    });
  } catch (error) {
    const { status, message } = statusFor(error);
    if (status === 500) logUnexpected('event calendar')(error);
    return Response.json(
      { error: status === 500 ? 'The calendar file could not be made.' : message },
      { status, headers },
    );
  }
}
