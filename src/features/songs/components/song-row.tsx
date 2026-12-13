import { ExternalLink, Guitar, MicVocal, Play, Search } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CHORD_SEARCH, chordSearchUrl } from '@/lib/music/chords';
import { formatKey } from '@/lib/music/key';
import type { SongListItem } from '../service';

const action =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:min-h-9 md:min-w-9';

// Controls keep the same width in every row from the md breakpoint up, so they line up.
const chordsColumn = 'md:w-[7.25rem] md:justify-end';

/**
 * One song in a list (Songbook, Home). The row opens the song; beside it sit the things people
 * reach for most without opening it: the band's own chord sheet when the song has one, otherwise
 * the chords elsewhere (or a search for them), the lyrics once someone
 * saved a link, a recording to listen to, and whatever the page adds through `children` (for
 * example "add to the next event"). How often the song was played is part of the row text.
 */
export function SongRow({
  song,
  timeZone,
  children,
}: {
  song: SongListItem;
  /** The band's time zone, for the "last played" date. */
  timeZone: string;
  children?: ReactNode;
}) {
  const lastPlayed = song.lastPlayedAt
    ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone }).format(song.lastPlayedAt)
    : '';
  const listen = song.youtubeUrl
    ? { label: 'YouTube', href: song.youtubeUrl }
    : song.spotifyUrl
      ? { label: 'Spotify', href: song.spotifyUrl }
      : null;

  return (
    <li className="flex items-center gap-1">
      <Link
        href={`/songs/${song.id}`}
        className="-ml-2 flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted"
      >
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className="truncate font-medium">{song.title}</span>
            {song.archived && (
              <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                Archived
              </span>
            )}
          </span>
          {/* Up to two lines on a phone, so the play history is not cut off. */}
          <span className="line-clamp-2 text-sm text-muted-foreground">
            {[
              song.artist,
              song.timesPlayed > 0
                ? `Played ${song.timesPlayed}×, last ${lastPlayed}${song.lastKey ? ` in ${formatKey(song.lastKey)}` : ''}`
                : 'Not played yet',
              song.genre,
              song.tags.length > 0 && song.tags.join(', '),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
        {song.preferredKey && (
          <span
            title={`Preferred key: ${formatKey(song.preferredKey)}`}
            className="shrink-0 text-sm text-muted-foreground tabular-nums"
          >
            <span className="sr-only">Key {formatKey(song.preferredKey)}</span>
            <span aria-hidden>{song.preferredKey}</span>
          </span>
        )}
      </Link>

      <div className="flex shrink-0 items-center">
        {song.hasSheet ? (
          // The band's own sheet is what it plays from (BR-18.6): it takes the place of the chords
          // link, which stays on the song's page.
          <Link
            href={`/songs/${song.id}/sheet`}
            title="Open the chord sheet"
            className={`${action} ${chordsColumn} font-medium text-foreground`}
          >
            <Guitar aria-hidden className="size-[1.125rem] md:hidden" />
            <span className="max-md:sr-only">Sheet</span>
            <span className="sr-only"> for {song.title}</span>
          </Link>
        ) : song.chordUrl ? (
          <a
            href={song.chordUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Open the chords"
            className={`${action} ${chordsColumn}`}
          >
            {/* A phone shows the instrument alone; wider screens spell it out. */}
            <Guitar aria-hidden className="size-[1.125rem] md:hidden" />
            <span className="max-md:sr-only">Chords</span>
            <ExternalLink aria-hidden className="size-3 max-md:hidden" />
            <span className="sr-only"> for {song.title} (opens in a new tab)</span>
          </a>
        ) : (
          <a
            href={chordSearchUrl(song.title)}
            target="_blank"
            rel="noopener noreferrer"
            title={`Find chords on ${CHORD_SEARCH.label}`}
            className={`${action} ${chordsColumn}`}
          >
            <Search aria-hidden className="size-4 md:size-3" />
            <span className="max-md:sr-only">Find chords</span>
            <span className="sr-only">
              {' '}
              for {song.title} on {CHORD_SEARCH.label} (opens in a new tab)
            </span>
          </a>
        )}
        {song.lyricsUrl ? (
          <a
            href={song.lyricsUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Open the lyrics"
            className={action}
          >
            <MicVocal aria-hidden className="size-4" />
            <span className="sr-only">Lyrics for {song.title} (opens in a new tab)</span>
          </a>
        ) : (
          <span aria-hidden className="hidden w-9 md:block" />
        )}
        {listen ? (
          <a
            href={listen.href}
            target="_blank"
            rel="noopener noreferrer"
            title={`Listen on ${listen.label}`}
            className={`${action} max-md:hidden`}
          >
            <Play aria-hidden className="size-4" />
            <span className="sr-only">
              Listen to {song.title} on {listen.label} (opens in a new tab)
            </span>
          </a>
        ) : (
          <span aria-hidden className="hidden w-9 md:block" />
        )}
        {children}
      </div>
    </li>
  );
}
