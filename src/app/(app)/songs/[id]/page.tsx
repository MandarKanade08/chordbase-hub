import { ChevronRight, ExternalLink, FileText, Plus, Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { ActionForm } from '@/components/forms/action-form';
import { PageHeader, Section } from '@/components/layout/page-header';
import { TrailPager } from '@/components/layout/trail';
import { buttonVariants } from '@/components/ui/button';
import { listEvents } from '@/features/events';
import { addExistingSongToEventAction } from '@/features/events/actions';
import { listEventsInputSchema } from '@/features/events/validation';
import { formatEventTime } from '@/lib/time/zoned';
import { getBandProfile, getServiceCtx, requireMember } from '@/features/members';
import { listPlaylists } from '@/features/playlists';
import { addSongToPlaylistAction } from '@/features/playlists/actions';
import {
  archiveSongAction,
  restoreSongAction,
  setSongLinkAction,
  updateSongAction,
} from '@/features/songs/actions';
import { songFields } from '@/features/songs/components/song-fields';
import { getSong } from '@/features/songs/service';
import {
  CHORD_SEARCH,
  chordSearchUrl,
  chordSearchWithArtistUrl,
  primaryArtist,
} from '@/lib/music/chords';
import { formatDuration } from '@/lib/music/duration';
import { LYRICS_SEARCH, lyricsSearchUrl } from '@/lib/music/lyrics';
import { formatKey } from '@/lib/music/key';
import { DomainError } from '@/lib/result';

export const metadata: Metadata = { title: 'Song' };
export const dynamic = 'force-dynamic';

const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });

async function loadSong(id: string) {
  try {
    return await getSong(await getServiceCtx(), { id });
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') notFound();
    throw error;
  }
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="eyebrow">{label}</dt>
      <dd className="mt-1 truncate text-sm font-medium">{children}</dd>
    </div>
  );
}

export default async function SongPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { actor } = await requireMember();
  const song = await loadSong(id);
  const eventCtx = await getServiceCtx();
  const [upcoming, band, myPlaylists] = await Promise.all([
    song.archived
      ? null
      : listEvents(eventCtx, listEventsInputSchema.parse({ scope: 'upcoming', pageSize: 50 })),
    getBandProfile(eventCtx.db, actor.bandId),
    // The member's own playlists (FR-19), each knowing whether it holds this song.
    listPlaylists(eventCtx, { songId: song.id }),
  ]);
  const holding = myPlaylists.filter((p) => p.hasSong);
  const notHolding = myPlaylists.filter((p) => !p.hasSong);
  const addable = (upcoming?.items ?? []).filter((e) => e.status !== 'cancelled');

  const playDate = new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeZone: band.timeZone,
  });

  const links = [
    { label: 'Chords', href: song.chordUrl },
    { label: 'Lyrics', href: song.lyricsUrl },
    { label: 'YouTube', href: song.youtubeUrl },
    { label: 'Spotify', href: song.spotifyUrl },
  ].filter((l): l is { label: string; href: string } => Boolean(l.href));
  // No link saved yet: offer a search instead (plain links the member follows; nothing is fetched).
  // Chords are searched by the song name alone; a second search adds the first-named artist for
  // names that many songs share (BR-03.9).
  const searches: { label: string; href: string; site: string }[] = [];
  if (!song.chordUrl) {
    searches.push({
      label: 'Find chords',
      href: chordSearchUrl(song.title),
      site: CHORD_SEARCH.label,
    });
  }
  if (!song.lyricsUrl) {
    searches.push({
      label: 'Find lyrics',
      href: lyricsSearchUrl(song.title),
      site: LYRICS_SEARCH.label,
    });
  }
  const chordSearchWithArtist = song.chordUrl
    ? null
    : chordSearchWithArtistUrl(song.title, song.artist);
  const canEdit = !song.archived;

  const facts = [
    song.durationSeconds && { label: 'Length', value: formatDuration(song.durationSeconds) },
    song.genre && { label: 'Genre', value: song.genre },
    song.tags.length > 0 && { label: 'Tags', value: song.tags.join(', ') },
    song.stats.keys.length > 1 && {
      label: 'Keys played',
      value: song.stats.keys.map((k) => formatKey(k)).join(', '),
    },
    song.stats.longestGapDays !== null && {
      label: 'Longest gap',
      value: `${song.stats.longestGapDays} days`,
    },
    { label: 'Added', value: `${dateFormat.format(song.createdAt)} by ${song.createdByName}` },
    {
      label: 'Last updated',
      value: `${dateFormat.format(song.updatedAt)} by ${song.updatedByName}`,
    },
  ].filter((f): f is { label: string; value: string } => Boolean(f));

  return (
    <div className="space-y-8">
      <PageHeader
        top={<TrailPager fallback={{ href: '/songs', label: 'Songbook' }} />}
        title={song.title}
        description={song.artist}
      />

      {song.archived && (
        <p className="rounded-lg bg-muted px-4 py-3 text-sm">
          This song is archived. It is hidden from lists but keeps its history.
        </p>
      )}

      {(links.length > 0 || searches.length > 0 || song.hasSheet || canEdit) && (
        <ul className="flex flex-wrap gap-2">
          {/* The band's own chord sheet (FR-18): open it to play from, or start one. */}
          {song.hasSheet ? (
            <li>
              <Link href={`/songs/${song.id}/sheet`} className={buttonVariants()}>
                <FileText aria-hidden className="size-4" />
                Chord sheet
              </Link>
            </li>
          ) : (
            canEdit && (
              <li>
                <Link
                  href={`/songs/${song.id}/sheet/edit`}
                  className={buttonVariants({ variant: 'outline' })}
                >
                  <Plus aria-hidden className="size-3.5 text-muted-foreground" />
                  Write chord sheet
                </Link>
              </li>
            )
          )}
          {links.map((link) => (
            <li key={link.label}>
              <a
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: 'outline' })}
              >
                {link.label}
                <ExternalLink aria-hidden className="size-3.5 text-muted-foreground" />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </li>
          ))}
          {searches.map((search) => (
            <li key={search.label}>
              <a
                href={search.href}
                target="_blank"
                rel="noopener noreferrer"
                title={`Search ${search.site} for this song`}
                className={buttonVariants({ variant: 'outline' })}
              >
                <Search aria-hidden className="size-3.5 text-muted-foreground" />
                {search.label}
                <span className="sr-only"> on {search.site} (opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-5 border-y border-border py-4 sm:grid-cols-4">
        <Stat label="Preferred key">{song.preferredKey ? formatKey(song.preferredKey) : '—'}</Stat>
        <Stat label="Times played">
          {song.stats.timesPlayed}
          {song.stats.eventsPlayed !== song.stats.timesPlayed &&
            ` in ${song.stats.eventsPlayed} events`}
        </Stat>
        <Stat label="Last played">
          {song.stats.lastPlayedAt ? playDate.format(song.stats.lastPlayedAt) : 'Not yet'}
          {song.stats.lastKey && ` · ${song.stats.lastKey}`}
        </Stat>
        <Stat label="Added by">{song.createdByName}</Stat>
      </dl>

      {song.notes && (
        <Section title="Notes" id="notes">
          <p className="text-sm whitespace-pre-wrap">{song.notes}</p>
        </Section>
      )}

      {canEdit && !song.chordUrl && (
        <Section title="Chords link" id="chords-link">
          <p className="mb-3 text-sm text-muted-foreground">
            <span className="text-foreground">Find chords</span> searches {CHORD_SEARCH.label} for
            the song name. Pick the version you play, then paste its address here so everyone opens
            the same page.
            {chordSearchWithArtist && (
              <>
                {' '}
                Too many songs with this name?{' '}
                <a
                  href={chordSearchWithArtist}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-foreground underline underline-offset-4"
                >
                  Search with {primaryArtist(song.artist)}
                  <span className="sr-only"> on {CHORD_SEARCH.label} (opens in a new tab)</span>
                </a>
                .
              </>
            )}
          </p>
          <ActionForm
            row
            variant="outline"
            action={setSongLinkAction}
            submitLabel="Save link"
            pendingLabel="Saving…"
            hidden={{ id: song.id, field: 'chordUrl' }}
            fields={[
              {
                name: 'url',
                label: 'Address of the chords page',
                type: 'url',
                placeholder: 'https://tabs.ultimate-guitar.com/…',
              },
            ]}
          />
        </Section>
      )}

      {canEdit && !song.lyricsUrl && (
        <Section title="Lyrics link" id="lyrics-link">
          <p className="mb-3 text-sm text-muted-foreground">
            <span className="text-foreground">Find lyrics</span> runs a web search for the words.
            Paste the address of the page you like here.
          </p>
          <ActionForm
            row
            variant="outline"
            action={setSongLinkAction}
            submitLabel="Save link"
            pendingLabel="Saving…"
            hidden={{ id: song.id, field: 'lyricsUrl' }}
            fields={[
              {
                name: 'url',
                label: 'Address of the lyrics page',
                type: 'url',
                placeholder: 'https://…',
              },
            ]}
          />
        </Section>
      )}

      {upcoming && (
        <Section title="Add to an event" id="add-to-event">
          {addable.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No upcoming events.{' '}
              <Link href="/events/new" className="font-medium text-foreground underline">
                Create one
              </Link>{' '}
              to start a setlist.
            </p>
          ) : (
            <ActionForm
              row
              variant="outline"
              action={addExistingSongToEventAction}
              hidden={{ songId: song.id }}
              submitLabel="Add to setlist"
              pendingLabel="Adding…"
              fields={[
                {
                  name: 'eventId',
                  label: 'Event',
                  type: 'select',
                  options: addable.map((e) => ({
                    value: e.id,
                    label: `${e.name} · ${formatEventTime(e.startsAt, band.timeZone)}`,
                  })),
                },
              ]}
            />
          )}
        </Section>
      )}

      {(!song.archived || holding.length > 0) && (
        <Section title="Your playlists" id="your-playlists" aside="Only you see these">
          <div className="space-y-3">
            {holding.length > 0 && (
              <p className="text-sm">
                <span className="text-muted-foreground">In </span>
                {holding.map((p, index) => (
                  <span key={p.id}>
                    {index > 0 && <span className="text-muted-foreground">, </span>}
                    <Link
                      href={`/playlists/${p.id}`}
                      className="font-medium underline underline-offset-4"
                    >
                      {p.name}
                    </Link>
                  </span>
                ))}
              </p>
            )}
            {!song.archived &&
              (myPlaylists.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Keep your own lists of songs, for practice or your own gigs.{' '}
                  <Link href="/playlists" className="font-medium text-foreground underline">
                    Create a playlist
                  </Link>{' '}
                  to add this song to it.
                </p>
              ) : notHolding.length === 0 ? null : (
                <ActionForm
                  row
                  variant="outline"
                  action={addSongToPlaylistAction}
                  hidden={{ songId: song.id }}
                  submitLabel="Add to playlist"
                  pendingLabel="Adding…"
                  fields={[
                    {
                      name: 'playlistId',
                      label: 'Playlist',
                      type: 'select',
                      options: notHolding.map((p) => ({ value: p.id, label: p.name })),
                    },
                  ]}
                />
              ))}
          </div>
        </Section>
      )}

      <Section title="Play history" id="history">
        {song.stats.timesPlayed === 0 ? (
          <p className="text-sm text-muted-foreground">
            Not played yet. When this song is performed at an event, when and in which key will show
            up here.
          </p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {song.plays.map((play) => (
              <li key={play.itemId} className="py-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <Link
                    href={`/events/${play.eventId}`}
                    className="truncate font-medium underline-offset-4 hover:underline"
                  >
                    {play.eventName}
                  </Link>
                  <span className="shrink-0 text-sm text-muted-foreground">
                    {playDate.format(play.startsAt)}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {[
                    play.actualKey && `Key ${formatKey(play.actualKey)}`,
                    play.unplanned && 'Not planned',
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'No key recorded'}
                </p>
                {play.notes && <p className="mt-1 text-sm whitespace-pre-wrap">{play.notes}</p>}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Details" id="details">
        <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
          {facts.map((fact) => (
            <div key={fact.label} className="contents">
              <dt className="text-muted-foreground">{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <div className="border-t border-border">
        <details className="group border-b border-border">
          <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 text-sm font-medium">
            Edit song
            <ChevronRight
              aria-hidden
              className="size-4 text-muted-foreground transition-transform group-open:rotate-90"
            />
          </summary>
          <ActionForm
            className="max-w-md pt-2 pb-6"
            action={updateSongAction}
            submitLabel="Save changes"
            pendingLabel="Saving…"
            hidden={{ id: song.id }}
            fields={songFields(song)}
          />
        </details>

        {actor.role === 'admin' && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
            <p className="text-sm text-muted-foreground">
              {song.archived
                ? 'Restoring puts the song back in the Songbook.'
                : 'Archiving hides the song from lists. Its history stays.'}
            </p>
            {song.archived ? (
              <ActionForm
                inline
                variant="outline"
                action={restoreSongAction}
                hidden={{ id: song.id }}
                submitLabel="Restore song"
              />
            ) : (
              <ActionForm
                inline
                variant="danger"
                action={archiveSongAction}
                hidden={{ id: song.id }}
                submitLabel="Archive song"
                confirm={{ message: 'Archive this song?', label: 'Archive' }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
