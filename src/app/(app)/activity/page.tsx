import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState } from '@/components/layout/empty-state';
import { PageHeader } from '@/components/layout/page-header';
import { buttonVariants } from '@/components/ui/button';
import { Tabs } from '@/components/ui/tabs';
import {
  ACTIVITY_AREAS,
  listActivity,
  listActivityInputSchema,
  type ActivityArea,
  type ActivityEntry,
} from '@/features/activity';
import { getBandProfile, getServiceCtx, requireAdmin } from '@/features/members';

export const metadata: Metadata = { title: 'Activity' };
export const dynamic = 'force-dynamic';

type Params = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const AREA_LABELS: Record<ActivityArea, string> = {
  all: 'All',
  songs: 'Songs',
  events: 'Events',
  votes: 'Votes',
  members: 'Members',
  settings: 'Settings',
};

/** Songs and events have a page of their own; other entries stand as text. */
function entryHref(entry: ActivityEntry): string | null {
  if (!entry.entityId) return null;
  if (entry.entityType === 'song') return `/songs/${entry.entityId}`;
  if (entry.entityType === 'event') return `/events/${entry.entityId}`;
  return null;
}

/**
 * The activity log (FR-13): what changed in the band's data, who did it and when. Admins only;
 * the service refuses everyone else, this guard only spares them the error page.
 */
export default async function ActivityPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { actor } = await requireAdmin();
  const raw = await searchParams;
  const filters = listActivityInputSchema.parse({ area: first(raw.area), page: first(raw.page) });
  const ctx = await getServiceCtx();
  const [list, band] = await Promise.all([
    listActivity(ctx, filters),
    getBandProfile(ctx.db, actor.bandId),
  ]);

  const href = (area: ActivityArea, page = 1) => {
    const query = [area !== 'all' && `area=${area}`, page > 1 && `page=${page}`].filter(Boolean);
    return `/activity${query.length > 0 ? `?${query.join('&')}` : ''}`;
  };

  const dayFormat = new Intl.DateTimeFormat('en-GB', {
    timeZone: band.timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const timeFormat = new Intl.DateTimeFormat('en-GB', {
    timeZone: band.timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  // One group per day, in the band's time zone, in the order the entries came (newest first).
  const days: { day: string; entries: ActivityEntry[] }[] = [];
  for (const entry of list.items) {
    const day = dayFormat.format(entry.at);
    const last = days[days.length - 1];
    if (last?.day === day) last.entries.push(entry);
    else days.push({ day, entries: [entry] });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Activity"
        description="Every change to the band’s songs, events and members, newest first. Only admins see this page."
      />

      <div>
        <Tabs
          label="Kind of change"
          items={ACTIVITY_AREAS.map((area) => ({
            href: href(area),
            label: AREA_LABELS[area],
            active: filters.area === area,
          }))}
        />

        {days.length === 0 ? (
          <div className="pt-5">
            <EmptyState title={filters.page > 1 ? 'Nothing further back' : 'Nothing here yet'}>
              {filters.area === 'all'
                ? 'Changes appear here as members add songs, plan events and vote.'
                : 'No change of this kind has been recorded.'}
            </EmptyState>
          </div>
        ) : (
          days.map(({ day, entries }) => (
            <section key={day} aria-label={day} className="pt-5">
              <h2 className="eyebrow mb-1">{day}</h2>
              <ul className="divide-y divide-border border-y border-border">
                {entries.map((entry) => {
                  const link = entryHref(entry);
                  return (
                    <li key={entry.id} className="flex items-baseline gap-3 py-2.5 text-sm">
                      <time
                        dateTime={entry.at.toISOString()}
                        className="w-11 shrink-0 text-muted-foreground tabular-nums"
                      >
                        {timeFormat.format(entry.at)}
                      </time>
                      {link ? (
                        <Link
                          href={link}
                          className="min-w-0 break-words underline-offset-4 hover:underline"
                        >
                          {entry.summary}
                        </Link>
                      ) : (
                        <span className="min-w-0 break-words">{entry.summary}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>

      {(filters.page > 1 || list.hasNext) && (
        <nav aria-label="Pages" className="flex gap-2">
          {filters.page > 1 && (
            <Link
              href={href(filters.area, filters.page - 1)}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              Newer
            </Link>
          )}
          {list.hasNext && (
            <Link
              href={href(filters.area, filters.page + 1)}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              Older
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
