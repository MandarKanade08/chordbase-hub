'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The list a member opened an item from, in the order it was shown: a page of the Songbook with
 * its filters, an event's setlist, a list on Home. It lets the item's page offer "previous" and
 * "next" and a way back to that exact list, so going through several items needs no return trip.
 * Kept in the browser tab only (sessionStorage); it is a convenience, never a source of truth.
 */
export interface Trail {
  /** Shown on the way back, e.g. "Songbook" or the event's name. */
  name: string;
  /** Where the list lives, including its filters. */
  href: string;
  items: { href: string; label: string }[];
}

const KEY = 'chordbase.trail';

function readRaw(): string | null {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return null; // Storage blocked: the pager simply does not show.
  }
}

function parseTrail(raw: string | null): Trail | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Trail>;
    if (typeof value.name !== 'string' || typeof value.href !== 'string') return null;
    if (!Array.isArray(value.items)) return null;
    const items = value.items.filter(
      (item) => typeof item?.href === 'string' && typeof item?.label === 'string',
    );
    return { name: value.name, href: value.href, items };
  } catch {
    return null;
  }
}

const subscribe = () => () => {};

/** Wrap a list: opening anything inside it remembers the list as the current trail. */
export function TrailScope({ trail, children }: { trail: Trail; children: ReactNode }) {
  return (
    <div
      className="contents"
      onClickCapture={() => {
        try {
          window.sessionStorage.setItem(KEY, JSON.stringify(trail));
        } catch {
          // Storage blocked or full: navigation still works, only previous / next is missing.
        }
      }}
    >
      {children}
    </div>
  );
}

/**
 * Forgets the trail. Shown on the pages before sign-in, so the list one member came from (which
 * may be a private playlist, FR-19) is never offered to the next person who signs in on the same
 * computer.
 */
export function ClearTrail() {
  useEffect(() => {
    try {
      window.sessionStorage.removeItem(KEY);
    } catch {
      // Storage blocked: there is no trail to forget.
    }
  }, []);
  return null;
}

const stepClass =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:min-h-9 md:min-w-9';

/**
 * Top of an item page: the way back to the list it was opened from and, when that list is known,
 * previous / next within it. The left and right arrow keys do the same while no field has focus.
 */
export function TrailPager({ fallback }: { fallback: { href: string; label: string } }) {
  const pathname = usePathname();
  const router = useRouter();
  // The tab's storage does not exist on the server: start without a trail, then read it.
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  const trail = useMemo(() => parseTrail(raw), [raw]);

  const index = trail ? trail.items.findIndex((item) => item.href === pathname) : -1;
  const known = trail !== null && index >= 0;
  const previous = known ? (trail.items[index - 1] ?? null) : null;
  const next = known ? (trail.items[index + 1] ?? null) : null;
  const back = known ? { href: trail.href, label: trail.name } : fallback;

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
    <div className="flex items-center justify-between gap-3">
      <Link
        href={back.href}
        className="-ml-1 inline-flex min-h-11 min-w-0 items-center gap-0.5 pr-2 text-sm text-muted-foreground transition-colors hover:text-foreground md:min-h-9"
      >
        <ChevronLeft aria-hidden className="size-4 shrink-0" />
        <span className="truncate">{back.label}</span>
      </Link>

      {known && trail.items.length > 1 && (
        <nav aria-label={`Previous and next in ${trail.name}`} className="flex items-center">
          <span className="mr-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
            {index + 1} of {trail.items.length}
          </span>
          {previous ? (
            <Link
              href={previous.href}
              title={`Previous: ${previous.label} (left arrow key)`}
              aria-keyshortcuts="ArrowLeft"
              className={stepClass}
            >
              <ChevronLeft aria-hidden className="size-4" />
              <span className="sr-only">Previous: {previous.label}</span>
            </Link>
          ) : (
            <span aria-hidden className={cn(stepClass, 'pointer-events-none opacity-30')}>
              <ChevronLeft className="size-4" />
            </span>
          )}
          {next ? (
            <Link
              href={next.href}
              title={`Next: ${next.label} (right arrow key)`}
              aria-keyshortcuts="ArrowRight"
              className={stepClass}
            >
              <span className="hidden max-w-40 truncate md:inline">{next.label}</span>
              <span className="sr-only md:hidden">Next: {next.label}</span>
              <ChevronRight aria-hidden className="size-4 shrink-0" />
            </Link>
          ) : (
            <span aria-hidden className={cn(stepClass, 'pointer-events-none opacity-30')}>
              <ChevronRight className="size-4" />
            </span>
          )}
        </nav>
      )}
    </div>
  );
}
