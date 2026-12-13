import { ExternalLink, Search } from 'lucide-react';
import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { CHORD_SEARCH, chordSearchUrl } from '@/lib/music/chords';
import { PlayHeader, type PlaySetlist } from './play-header';

interface Props {
  songId: string;
  title: string;
  artist: string | null;
  /** The saved chords page, if the song has one. */
  chordUrl: string | null;
  setlist: PlaySetlist;
}

/**
 * A setlist song that has no sheet in the app, met while stepping through the setlist in the play
 * view: it keeps its place (previous / next still work) and offers the chords elsewhere.
 */
export function SheetMissing({ songId, title, artist, chordUrl, setlist }: Props) {
  return (
    <div className="min-h-dvh">
      <PlayHeader songId={songId} title={title} artist={artist} setlist={setlist} />
      <main id="main" className="mx-auto max-w-3xl space-y-4 px-4 pt-10 text-center">
        <p className="text-sm text-muted-foreground">This song has no chord sheet in the app.</p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <a
            href={chordUrl ?? chordSearchUrl(title)}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: 'primary' })}
          >
            {chordUrl ? (
              <ExternalLink aria-hidden className="size-4" />
            ) : (
              <Search aria-hidden className="size-4" />
            )}
            {chordUrl ? 'Open chords' : 'Find chords'}
            <span className="sr-only">
              {' '}
              for {title}
              {!chordUrl && ` on ${CHORD_SEARCH.label}`} (opens in a new tab)
            </span>
          </a>
          <Link
            href={`/songs/${songId}/sheet/edit`}
            className={buttonVariants({ variant: 'outline' })}
          >
            Write chord sheet
          </Link>
        </div>
      </main>
    </div>
  );
}
