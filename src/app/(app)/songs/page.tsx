import { ChevronDown, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { EmptyState } from '@/components/layout/empty-state';
import { PageHeader } from '@/components/layout/page-header';
import { TrailScope } from '@/components/layout/trail';
import { buttonVariants } from '@/components/ui/button';
import { getEvent, getNextEvent } from '@/features/events';
import { AddToNextEvent } from '@/features/events/components/add-to-next-event';
import { getBandProfile, getServiceCtx } from '@/features/members';
import { FilterForm } from '@/features/songs/components/filter-form';
import { SearchBox } from '@/features/songs/components/search-box';
import { SongRow } from '@/features/songs/components/song-row';
import { listFacets, listSongs } from '@/features/songs/service';
import { songsHref } from '@/features/songs/url';
import { listSongsInputSchema } from '@/features/songs/validation';

export const metadata: Metadata = { title: 'Songbook' };
export const dynamic = 'force-dynamic';

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function SongbookPage({ searchParams }: { searchParams: Promise<Params> }) {
  const raw = await searchParams;
  const filters = listSongsInputSchema.parse({
    q: first(raw.q),
    genre: first(raw.genre),
    tag: first(raw.tag),
    sort: first(raw.sort),
    neverPlayed: first(raw.never),
    notPlayedDays: first(raw.days),
    includeArchived: first(raw.archived),
    page: first(raw.page),
  });
  // The URL form of the active filters, reused for links that change one of them.
  const current = {
    q: filters.q || undefined,
    genre: filters.genre,
    tag: filters.tag,
    sort: filters.sort === 'recent' ? undefined : filters.sort,
    never: filters.neverPlayed ? '1' : undefined,
    days: filters.notPlayedDays ? String(filters.notPlayedDays) : undefined,
    archived: filters.includeArchived ? '1' : undefined,
  };
  // What sits behind "Filters": everything except the search text.
  const extra = [
    current.genre,
    current.tag,
    current.sort,
    current.never,
    current.days,
    current.archived,
  ].filter(Boolean).length;
  const filtered = Boolean(current.q || extra > 0);

  const ctx = await getServiceCtx();
  const [list, facets, band, next] = await Promise.all([
    listSongs(ctx, filters),
    listFacets(ctx),
    getBandProfile(ctx.db, ctx.actor?.bandId ?? ''),
    getNextEvent(ctx),
  ]);
  // A page past the end (an old link, or the list shrank): go back to the first page rather than
  // tell someone with songs that the Songbook is empty.
  if (list.items.length === 0 && filters.page > 1) redirect(songsHref(current));
  // Rows can add a song to the next event in one tap; songs already in its setlist show a tick.
  const inNextSetlist = new Set(
    next ? (await getEvent(ctx, { id: next.id })).setlist.map((item) => item.song.id) : [],
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Songbook"
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/songs/bulk" className={buttonVariants({ variant: 'outline' })}>
              Bulk upload
            </Link>
            <Link href="/songs/new" className={buttonVariants()}>
              <Plus aria-hidden className="size-4" />
              Add song
            </Link>
          </div>
        }
      />

      <SearchBox initial={filters.q} />

      <div>
        <details className="group" open={extra > 0}>
          <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            Filters and sorting
            {extra > 0 && (
              <span className="rounded-full bg-foreground px-1.5 text-xs font-medium text-background tabular-nums">
                {extra}
              </span>
            )}
            <ChevronDown
              aria-hidden
              className="size-4 transition-transform group-open:rotate-180"
            />
          </summary>
          <FilterForm action="/songs" className="grid grid-cols-2 gap-3 pb-2 sm:grid-cols-4">
            {current.q && <input type="hidden" name="q" value={current.q} />}
            <label className="space-y-1">
              <span className="block text-xs text-muted-foreground">Genre</span>
              <select
                name="genre"
                defaultValue={filters.genre?.toLowerCase() ?? ''}
                className="field"
              >
                <option value="">Any</option>
                {facets.genres.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-xs text-muted-foreground">Tag</span>
              <select name="tag" defaultValue={filters.tag ?? ''} className="field">
                <option value="">Any</option>
                {facets.tags.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-xs text-muted-foreground">Not played in</span>
              <select
                name="days"
                defaultValue={filters.notPlayedDays ? String(filters.notPlayedDays) : ''}
                className="field"
              >
                <option value="">Any time</option>
                <option value="30">30 days</option>
                <option value="90">90 days</option>
                <option value="180">180 days</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-xs text-muted-foreground">Sort by</span>
              <select
                name="sort"
                defaultValue={filters.sort === 'recent' ? '' : filters.sort}
                className="field"
              >
                <option value="">Recently added</option>
                <option value="title">Title A–Z</option>
                <option value="most_played">Most played</option>
                <option value="least_recent">Least recently played</option>
              </select>
            </label>
            <div className="col-span-2 flex flex-wrap items-center gap-x-5 sm:col-span-4">
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="never"
                  value="1"
                  defaultChecked={filters.neverPlayed}
                  className="size-4 accent-foreground"
                />
                Never played
              </label>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="archived"
                  value="1"
                  defaultChecked={filters.includeArchived}
                  className="size-4 accent-foreground"
                />
                Include archived
              </label>
              {/* Without JavaScript the filters apply with this button. */}
              <noscript>
                <button
                  type="submit"
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  Apply
                </button>
              </noscript>
              {filtered && (
                // A full page load, so the search box and these fields start empty again.
                // eslint-disable-next-line @next/next/no-html-link-for-pages
                <a
                  href="/songs"
                  className="ml-auto inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  Clear all
                </a>
              )}
            </div>
          </FilterForm>
        </details>

        {list.items.length === 0 ? (
          <div className="pt-2">
            {filtered ? (
              <EmptyState
                title="No songs match"
                action={{ href: '/songs', label: 'Clear filters', reload: true }}
              >
                Try a shorter search or fewer filters.
              </EmptyState>
            ) : (
              <EmptyState
                title="Your Songbook is empty"
                action={{ href: '/songs/new', label: 'Add the first song' }}
              >
                Every song your band knows or wants to learn lives here.
              </EmptyState>
            )}
          </div>
        ) : (
          <>
            {next && (
              <p className="pb-2 text-xs text-muted-foreground">
                The list button on a row adds the song to{' '}
                <Link
                  href={`/events/${next.id}`}
                  className="font-medium text-foreground underline-offset-4 hover:underline"
                >
                  {next.name}
                </Link>
                .
              </p>
            )}
            {/* Opening a song from here remembers this list, so the song page can step through it. */}
            <TrailScope
              trail={{
                name: 'Songbook',
                href: songsHref(current, { page: list.page > 1 ? String(list.page) : undefined }),
                items: list.items.map((song) => ({ href: `/songs/${song.id}`, label: song.title })),
              }}
            >
              <ul className="divide-y divide-border border-y border-border">
                {list.items.map((song) => (
                  <SongRow key={song.id} song={song} timeZone={band.timeZone}>
                    {next && !song.archived && (
                      <AddToNextEvent
                        songId={song.id}
                        songTitle={song.title}
                        event={{ id: next.id, name: next.name }}
                        inSetlist={inNextSetlist.has(song.id)}
                      />
                    )}
                  </SongRow>
                ))}
              </ul>
            </TrailScope>
          </>
        )}
      </div>

      {(list.page > 1 || list.hasNext) && (
        <nav aria-label="Pages" className="flex items-center justify-between">
          {list.page > 1 ? (
            <Link
              href={songsHref(current, { page: list.page > 2 ? String(list.page - 1) : undefined })}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted-foreground">Page {list.page}</span>
          {list.hasNext ? (
            <Link
              href={songsHref(current, { page: String(list.page + 1) })}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
