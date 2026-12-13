'use client';

import { ChevronLeft, ChevronRight, Pencil, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** The setlist the play view was opened from: where to go back to, and the songs either side. */
export interface PlaySetlist {
  /** The event's name. */
  name: string;
  href: string;
  position: number;
  total: number;
  previous: { href: string; label: string } | null;
  next: { href: string; label: string } | null;
}

interface Props {
  songId: string;
  title: string;
  artist: string | null;
  setlist?: PlaySetlist;
  /** "Edit" for a song that has a sheet; a song without one offers "Write chord sheet" itself. */
  canEdit?: boolean;
}

const step = buttonVariants({ variant: 'ghost', size: 'icon' });

/**
 * Top bar of the play view. Close goes back to where the member came from: the event when the
 * sheet was opened from its setlist, otherwise the song. From a setlist it also steps to the
 * previous and next song (left and right arrow keys while no field has focus).
 */
export function PlayHeader({ songId, title, artist, setlist, canEdit = false }: Props) {
  const router = useRouter();
  const previous = setlist?.previous ?? null;
  const next = setlist?.next ?? null;

  useEffect(() => {
    if (!previous && !next) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const goTo = event.key === 'ArrowLeft' ? previous : event.key === 'ArrowRight' ? next : null;
      if (!goTo) return;
      event.preventDefault();
      router.push(goTo.href);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [previous, next, router]);

  return (
    <header className="sticky top-0 z-10 flex items-center gap-1 border-b border-border bg-background/90 px-2 py-1 backdrop-blur sm:gap-2">
      <Link
        href={setlist ? setlist.href : `/songs/${songId}`}
        className={step}
        aria-label={
          setlist
            ? `Close and go back to ${setlist.name}`
            : 'Close the sheet and go back to the song'
        }
      >
        <X aria-hidden className="size-5" />
      </Link>
      <div className="min-w-0 flex-1">
        <h1 className="truncate font-semibold tracking-tight">{title}</h1>
        {artist && <p className="truncate text-xs text-muted-foreground">{artist}</p>}
      </div>

      {setlist && setlist.total > 1 && (
        <nav aria-label={`Previous and next in ${setlist.name}`} className="flex items-center">
          {previous ? (
            <Link
              href={previous.href}
              title={`Previous: ${previous.label} (left arrow key)`}
              aria-keyshortcuts="ArrowLeft"
              className={step}
            >
              <ChevronLeft aria-hidden className="size-5" />
              <span className="sr-only">Previous: {previous.label}</span>
            </Link>
          ) : (
            <span aria-hidden className={cn(step, 'pointer-events-none opacity-30')}>
              <ChevronLeft className="size-5" />
            </span>
          )}
          <span className="px-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
            {setlist.position}
            <span className="max-sm:sr-only"> of {setlist.total}</span>
          </span>
          {next ? (
            <Link
              href={next.href}
              title={`Next: ${next.label} (right arrow key)`}
              aria-keyshortcuts="ArrowRight"
              className={step}
            >
              <ChevronRight aria-hidden className="size-5" />
              <span className="sr-only">Next: {next.label}</span>
            </Link>
          ) : (
            <span aria-hidden className={cn(step, 'pointer-events-none opacity-30')}>
              <ChevronRight className="size-5" />
            </span>
          )}
        </nav>
      )}

      {canEdit && (
        <Link
          href={`/songs/${songId}/sheet/edit`}
          className={buttonVariants({ variant: 'ghost', size: 'sm' })}
        >
          <Pencil aria-hidden className="size-4" />
          <span className={cn(setlist && 'max-sm:sr-only')}>Edit</span>
        </Link>
      )}
    </header>
  );
}
