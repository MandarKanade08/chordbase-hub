import { ExternalLink, Search } from 'lucide-react';
import Link from 'next/link';
import { CHORD_SEARCH, chordSearchUrl } from '@/lib/music/chords';
import { LYRICS_SEARCH, lyricsSearchUrl } from '@/lib/music/lyrics';
import { cn } from '@/lib/utils';
import { playHref } from '../play';
import type { SetlistItemView } from '../service';

const rowLinkClass =
  'inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:min-h-8';

/** A link on a setlist row. `search` names the site when the link is a search, not a saved page. */
interface RowLink {
  label: string;
  href: string;
  search: string | false;
  /** A page of this app (the chord sheet): opens in the same tab. */
  internal?: boolean;
}

/**
 * What a setlist row links to: the band's own chord sheet first (FR-18), then chords and lyrics
 * (the saved page, or a search for it), then the recordings. `reading` keeps only what is read
 * while playing. The sheet opens knowing its setlist, so the play view can step through it.
 */
export function setlistRowLinks(
  eventId: string,
  item: Pick<SetlistItemView, 'id' | 'song'>,
  reading = false,
): RowLink[] {
  const { song } = item;
  const links: RowLink[] = [];
  if (song.hasSheet) {
    links.push({ label: 'Sheet', href: playHref(eventId, item), search: false, internal: true });
  }
  links.push(
    song.chordUrl
      ? { label: 'Chords', href: song.chordUrl, search: false }
      : { label: 'Find chords', href: chordSearchUrl(song.title), search: CHORD_SEARCH.label },
    song.lyricsUrl
      ? { label: 'Lyrics', href: song.lyricsUrl, search: false }
      : { label: 'Find lyrics', href: lyricsSearchUrl(song.title), search: LYRICS_SEARCH.label },
  );
  if (!reading) {
    if (song.youtubeUrl) links.push({ label: 'YouTube', href: song.youtubeUrl, search: false });
    if (song.spotifyUrl) links.push({ label: 'Spotify', href: song.spotifyUrl, search: false });
  }
  return links;
}

export function SetlistRowLinks({
  links,
  songTitle,
  className,
}: {
  links: RowLink[];
  songTitle: string;
  className?: string;
}) {
  if (links.length === 0) return null;
  return (
    <div className={cn('flex items-center gap-0.5', className)}>
      {links.map((link) =>
        link.internal ? (
          <Link
            key={link.label}
            href={link.href}
            className={`${rowLinkClass} font-medium text-foreground`}
          >
            {link.label}
            <span className="sr-only"> for {songTitle}</span>
          </Link>
        ) : (
          <a
            key={link.label}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            className={rowLinkClass}
          >
            {link.search && <Search aria-hidden className="size-3" />}
            {link.label}
            {!link.search && <ExternalLink aria-hidden className="size-3" />}
            <span className="sr-only">
              {' '}
              for {songTitle}
              {link.search && ` on ${link.search}`} (opens in a new tab)
            </span>
          </a>
        ),
      )}
    </div>
  );
}
