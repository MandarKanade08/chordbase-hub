import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState } from '@/components/layout/empty-state';
import { PageHeader } from '@/components/layout/page-header';
import { buttonVariants } from '@/components/ui/button';
import { Tabs } from '@/components/ui/tabs';
import { listEvents } from '@/features/events';
import { TYPE_LABELS } from '@/features/events/components/event-fields';
import { EventStatusBadge, setlistSummary } from '@/features/events/components/event-status-badge';
import { listEventsInputSchema } from '@/features/events/validation';
import { getBandProfile, getServiceCtx } from '@/features/members';

export const metadata: Metadata = { title: 'Events' };
export const dynamic = 'force-dynamic';

type Params = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function EventsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const raw = await searchParams;
  const filters = listEventsInputSchema.parse({
    scope: first(raw.scope),
    page: first(raw.page),
    includeArchived: first(raw.archived),
  });
  const ctx = await getServiceCtx();
  const [list, band] = await Promise.all([
    listEvents(ctx, filters),
    getBandProfile(ctx.db, ctx.actor?.bandId ?? ''),
  ]);
  const href = (scope: string, page = 1) =>
    `/events?scope=${scope}${page > 1 ? `&page=${page}` : ''}${filters.includeArchived ? '&archived=1' : ''}`;

  // The date is the first thing people look for: it gets its own column, in the band's time zone.
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: band.timeZone, ...options });
  const dayFormat = part({ day: 'numeric' });
  const monthFormat = part({ month: 'short' });
  const yearFormat = part({ year: 'numeric' });
  const timeFormat = part({
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const thisYear = yearFormat.format(ctx.clock.now());

  return (
    <div className="space-y-5">
      <PageHeader
        title="Events"
        action={
          <Link href="/events/new" className={buttonVariants()}>
            <Plus aria-hidden className="size-4" />
            Create event
          </Link>
        }
      />

      <div>
        <Tabs
          label="Upcoming or past"
          items={(['upcoming', 'past'] as const).map((scope) => ({
            href: href(scope),
            label: scope === 'upcoming' ? 'Upcoming' : 'Past',
            active: filters.scope === scope,
          }))}
        />

        {list.items.length === 0 ? (
          <div className="pt-5">
            <EmptyState
              title={filters.scope === 'upcoming' ? 'No upcoming events' : 'No past events'}
              action={{ href: '/events/new', label: 'Create an event' }}
            >
              Rehearsals, jams and gigs, each with its own setlist.
            </EmptyState>
          </div>
        ) : (
          <ul className="divide-y divide-border border-b border-border">
            {list.items.map((event) => {
              const year = yearFormat.format(event.startsAt);
              return (
                <li key={event.id}>
                  <Link
                    href={`/events/${event.id}`}
                    className="-mx-2 flex items-center gap-4 rounded-lg px-2 py-3 transition-colors hover:bg-muted"
                  >
                    <span aria-hidden className="w-11 shrink-0 text-center">
                      <span className="block text-xl leading-6 font-semibold tabular-nums">
                        {dayFormat.format(event.startsAt)}
                      </span>
                      <span className="eyebrow block">
                        {monthFormat.format(event.startsAt)}
                        {year !== thisYear && ` ${year.slice(2)}`}
                      </span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span className="truncate font-medium">{event.name}</span>
                        <EventStatusBadge status={event.status} />
                        {event.archived && (
                          <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                            Archived
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-sm text-muted-foreground">
                        <span className="sr-only">
                          {dayFormat.format(event.startsAt)} {monthFormat.format(event.startsAt)}{' '}
                          {year},{' '}
                        </span>
                        {[TYPE_LABELS[event.type], timeFormat.format(event.startsAt), event.venue]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      <span className="block text-sm text-muted-foreground">
                        {setlistSummary(event)}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {(filters.page > 1 || list.hasNext) && (
        <nav aria-label="Pages" className="flex gap-2">
          {filters.page > 1 && (
            <Link
              href={href(filters.scope, filters.page - 1)}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              Previous
            </Link>
          )}
          {list.hasNext && (
            <Link
              href={href(filters.scope, filters.page + 1)}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              Next
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
