import { ArrowRight, ExternalLink } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState } from '@/components/layout/empty-state';
import { PageHeader, Section } from '@/components/layout/page-header';
import { TrailScope } from '@/components/layout/trail';
import { buttonVariants } from '@/components/ui/button';
import { TYPE_LABELS } from '@/features/events/components/event-fields';
import { EventStatusBadge, setlistSummary } from '@/features/events/components/event-status-badge';
import { getHome } from '@/features/home';
import { getServiceCtx, requireMember } from '@/features/members';
import { SongRow } from '@/features/songs';
import { formatEventTime } from '@/lib/time/zoned';

export const metadata: Metadata = { title: 'Home' };
export const dynamic = 'force-dynamic';

const rowLink =
  '-mx-2 flex min-h-14 items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted';

export default async function HomePage() {
  await requireMember();
  const home = await getHome(await getServiceCtx());
  const day = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: home.timeZone });
  const next = home.nextEvent;

  return (
    <div className="space-y-10">
      <PageHeader title="Home" />

      <Section title="Next event" id="next-event">
        {next ? (
          <div className="rounded-xl border border-border p-5">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-4">
              <div className="min-w-0 space-y-1">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xl font-semibold tracking-tight">
                  {next.name}
                  <EventStatusBadge status={next.status} />
                </p>
                <p className="text-sm text-muted-foreground">
                  {[
                    TYPE_LABELS[next.type],
                    formatEventTime(next.startsAt, home.timeZone),
                    next.venue,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <p className="text-sm text-muted-foreground">{setlistSummary(next)}</p>
              </div>
              <Link href={`/events/${next.id}`} className={buttonVariants()}>
                Open setlist
                <ArrowRight aria-hidden className="size-4" />
              </Link>
            </div>
          </div>
        ) : (
          <EmptyState
            compact
            title="No upcoming event"
            action={{ href: '/events/new', label: 'Create an event' }}
          >
            Plan your next rehearsal, jam or gig.
          </EmptyState>
        )}
      </Section>

      {home.needsWrapUp.length > 0 && (
        <Section title="Needs wrap-up" id="wrap-up">
          <ul className="divide-y divide-border border-y border-border">
            {home.needsWrapUp.map((event) => (
              <li key={event.id}>
                <Link href={`/events/${event.id}?mode=record`} className={rowLink}>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{event.name}</span>
                    <span className="block text-sm text-muted-foreground">
                      {formatEventTime(event.startsAt, home.timeZone)}
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-sm text-muted-foreground">
                    Record what was played
                    <ArrowRight aria-hidden className="size-4" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section
        title="Recently added"
        id="recently-added"
        aside={
          home.recentlyAdded.length > 0 && (
            <Link href="/songs" className="hover:text-foreground">
              View all
            </Link>
          )
        }
      >
        {home.recentlyAdded.length === 0 ? (
          <EmptyState
            compact
            title="No songs yet"
            action={{ href: '/songs/new', label: 'Add a song' }}
          >
            The newest songs in the Songbook show up here.
          </EmptyState>
        ) : (
          <TrailScope
            trail={{
              name: 'Home',
              href: '/home',
              items: home.recentlyAdded.map((song) => ({
                href: `/songs/${song.id}`,
                label: song.title,
              })),
            }}
          >
            <ul className="divide-y divide-border border-y border-border">
              {home.recentlyAdded.map((song) => (
                <SongRow key={song.id} song={song} timeZone={home.timeZone} />
              ))}
            </ul>
          </TrailScope>
        )}
      </Section>

      <Section title="Recently played" id="recent">
        {home.recentlyPlayed.length === 0 ? (
          <EmptyState compact title="Nothing played yet">
            After an event, record what you played and it shows up here.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {home.recentlyPlayed.map((play) => (
              <li
                key={play.itemId}
                className="flex min-h-14 items-center justify-between gap-3 py-2.5"
              >
                <span className="min-w-0">
                  <Link
                    href={`/songs/${play.song.id}`}
                    className="block truncate font-medium underline-offset-4 hover:underline"
                  >
                    {play.song.title}
                  </Link>
                  <span className="block truncate text-sm text-muted-foreground">
                    {day.format(play.playedAt)} ·{' '}
                    <Link
                      href={`/events/${play.eventId}`}
                      className="underline-offset-4 hover:text-foreground hover:underline"
                    >
                      {play.eventName}
                    </Link>
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  {play.actualKey && (
                    <span className="text-sm text-muted-foreground tabular-nums">
                      {play.actualKey}
                    </span>
                  )}
                  {play.song.chordUrl && (
                    <a
                      href={play.song.chordUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open the chords"
                      className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:min-h-9"
                    >
                      <span className="max-md:sr-only">Chords</span>
                      <ExternalLink aria-hidden className="size-4 md:size-3" />
                      <span className="sr-only"> for {play.song.title} (opens in a new tab)</span>
                    </a>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Quick actions" id="quick">
        <div className="flex flex-wrap gap-2">
          <Link href="/songs/new" className={buttonVariants({ variant: 'outline' })}>
            Add a song
          </Link>
          <Link href="/events/new" className={buttonVariants({ variant: 'outline' })}>
            Create an event
          </Link>
        </div>
      </Section>
    </div>
  );
}
