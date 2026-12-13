'use client';

import { ArrowUp, Minus, Pause, Play, Plus } from 'lucide-react';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { SCROLL_SPEEDS, scrollStep, startScroll } from '@/lib/music/autoscroll';
import type { SheetLine } from '@/lib/music/sheet';
import { TRANSPOSE_MAX, transposeKey, transposeSheet } from '@/lib/music/transpose';
import { PlayHeader, type PlaySetlist } from './play-header';
import { SheetDetails, SheetLines, type SheetDetailValues } from './sheet-lines';

/** Text sizes in pixels. */
export const TEXT_SIZES = [13, 15, 17, 19, 22, 25, 29, 34] as const;
const DEFAULT_SPEED = 3;
const DEFAULT_SIZE = 2;

// Speed, text size and transposition are remembered on this device (never on the server): a phone on a music
// stand and a laptop want different values. A tiny external store keeps the server render and the
// first client render identical.
const listeners = new Set<() => void>();
// What was chosen on this page. It wins over storage, so the controls also work in a browser
// that blocks storage (private mode, strict settings): the choice is then just not remembered.
const chosen = new Map<string, number>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function readIndex(key: string, fallback: number, max: number): number {
  const here = chosen.get(key);
  if (here !== undefined) return here;
  try {
    const raw = window.localStorage.getItem(key);
    const value = raw === null ? Number.NaN : Number(raw);
    return Number.isInteger(value) && value >= 0 && value <= max ? value : fallback;
  } catch {
    return fallback; // storage switched off: the defaults still work
  }
}

function writeIndex(key: string, value: number): void {
  chosen.set(key, value);
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Not remembered, that is all.
  }
  for (const listener of listeners) listener();
}

function useStoredIndex(key: string, fallback: number, max: number) {
  const value = useSyncExternalStore(
    subscribe,
    () => readIndex(key, fallback, max),
    () => fallback,
  );
  const change = (delta: number) =>
    writeIndex(key, Math.min(max, Math.max(0, readIndex(key, fallback, max) + delta)));
  return [value, change] as const;
}

interface Props {
  songId: string;
  title: string;
  artist: string | null;
  details: SheetDetailValues;
  lines: SheetLine[];
  /** e.g. "Bo, 12 Dec 2026". */
  lastChanged: string;
  /** Set when the sheet was opened from an event's setlist: close and previous / next use it. */
  setlist?: PlaySetlist;
}

/**
 * The play view of a chord sheet (FR-18, BR-18.7): nothing but the sheet, a text size, and a
 * scroll that moves by itself at a chosen speed. While it scrolls the screen is kept awake where
 * the browser allows it. Space starts and stops.
 */
export function SheetPlayer({
  songId,
  title,
  artist,
  details,
  lines,
  lastChanged,
  setlist,
}: Props) {
  const [playing, setPlaying] = useState(false);
  const [speed, changeSpeed] = useStoredIndex(
    `chordbase.sheet.speed.${songId}`,
    DEFAULT_SPEED,
    SCROLL_SPEEDS.length - 1,
  );
  const [size, changeSize] = useStoredIndex(
    'chordbase.sheet.size',
    DEFAULT_SIZE,
    TEXT_SIZES.length - 1,
  );
  // Transposition (BR-18.10), per song like the speed. Stored as 0…22 with "as written" in the
  // middle, so the same small store serves.
  const [shiftIndex, changeShift] = useStoredIndex(
    `chordbase.sheet.transpose.${songId}`,
    TRANSPOSE_MAX,
    TRANSPOSE_MAX * 2,
  );
  const shift = shiftIndex - TRANSPOSE_MAX;
  const shownLines = useMemo(
    () => transposeSheet(lines, shift, details.key),
    [lines, shift, details.key],
  );
  const shownDetails =
    shift === 0 || !details.key ? details : { ...details, key: transposeKey(details.key, shift) };
  const hasChords = lines.some((line) => line.kind === 'chords');

  // The scroll itself: every frame the page is put where it should be by now (see autoscroll.ts).
  useEffect(() => {
    if (!playing) return;
    const perSecond = SCROLL_SPEEDS[speed] ?? SCROLL_SPEEDS[DEFAULT_SPEED];
    let frame = 0;
    let state = startScroll(performance.now(), window.scrollY);
    const step = (now: number) => {
      state = scrollStep(state, now, window.scrollY, perSecond);
      window.scrollTo(0, state.position);
      const page = document.documentElement;
      if (window.innerHeight + window.scrollY >= page.scrollHeight - 1) {
        setPlaying(false); // the end of the sheet
        return;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed]);

  // Keep the screen on while scrolling. Not every browser can; then nothing happens.
  useEffect(() => {
    if (!playing || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const acquire = async () => {
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (stopped) void sentinel.release();
        else lock = sentinel;
      } catch {
        // Refused (battery saver, permissions): scrolling still works.
      }
    };
    // The browser drops the lock when the page is hidden; take it again on return.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release();
    };
  }, [playing]);

  // Space starts and stops, unless the focus is on a control that uses Space itself.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('button, a, input, select, textarea')) return;
      event.preventDefault();
      setPlaying((value) => !value);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const iconButton = buttonVariants({ variant: 'outline', size: 'icon' });

  return (
    <div className="min-h-dvh">
      <PlayHeader songId={songId} title={title} artist={artist} setlist={setlist} canEdit />

      {/* Room below the last line, so the end of the sheet can travel up the screen. */}
      <main
        id="main"
        className="mx-auto max-w-3xl space-y-5 px-4 pt-5 pb-[55vh]"
        style={{ fontSize: `${TEXT_SIZES[size] ?? TEXT_SIZES[DEFAULT_SIZE]}px` }}
      >
        <SheetDetails details={shownDetails} />
        {hasChords && (
          <div
            role="group"
            aria-label="Transpose"
            className="flex items-center gap-1 font-sans text-sm"
          >
            <span className="eyebrow mr-1">Transpose</span>
            <button
              type="button"
              className={iconButton}
              onClick={() => changeShift(-1)}
              disabled={shift === -TRANSPOSE_MAX}
              aria-label="Down a semitone"
            >
              <Minus aria-hidden className="size-4" />
            </button>
            <span className="w-8 text-center tabular-nums" aria-live="polite">
              <span className="sr-only">Transposed by </span>
              {shift > 0 ? `+${shift}` : shift}
            </span>
            <button
              type="button"
              className={iconButton}
              onClick={() => changeShift(1)}
              disabled={shift === TRANSPOSE_MAX}
              aria-label="Up a semitone"
            >
              <Plus aria-hidden className="size-4" />
            </button>
            {shift !== 0 && (
              <Button type="button" variant="ghost" size="sm" onClick={() => changeShift(-shift)}>
                As written
              </Button>
            )}
          </div>
        )}
        <SheetLines lines={shownLines} />
        <p className="pt-6 font-sans text-xs text-muted-foreground">
          Last changed by {lastChanged}
        </p>
      </main>

      <div
        role="toolbar"
        aria-label="Sheet controls"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        {/* Sized so that all seven controls fit a 360 px wide phone at full tap-target size. */}
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-1 px-2 py-2 sm:gap-2 sm:px-3">
          <Button
            type="button"
            onClick={() => setPlaying((value) => !value)}
            aria-pressed={playing}
            className="max-sm:px-3 sm:min-w-28"
          >
            {playing ? (
              <Pause aria-hidden className="size-4" />
            ) : (
              <Play aria-hidden className="size-4" />
            )}
            {playing ? 'Pause' : 'Scroll'}
          </Button>

          <div role="group" aria-label="Scroll speed" className="flex items-center gap-1">
            <button
              type="button"
              className={iconButton}
              onClick={() => changeSpeed(-1)}
              disabled={speed === 0}
              aria-label="Slower"
            >
              <Minus aria-hidden className="size-4" />
            </button>
            <span className="w-5 text-center text-sm tabular-nums sm:w-16" aria-live="polite">
              <span className="max-sm:sr-only">Speed </span>
              {speed + 1}
            </span>
            <button
              type="button"
              className={iconButton}
              onClick={() => changeSpeed(1)}
              disabled={speed === SCROLL_SPEEDS.length - 1}
              aria-label="Faster"
            >
              <Plus aria-hidden className="size-4" />
            </button>
          </div>

          <div role="group" aria-label="Text size" className="flex items-center gap-1">
            <button
              type="button"
              className={iconButton}
              onClick={() => changeSize(-1)}
              disabled={size === 0}
              aria-label="Smaller text"
            >
              <span aria-hidden className="text-xs font-semibold">
                A
              </span>
            </button>
            <button
              type="button"
              className={iconButton}
              onClick={() => changeSize(1)}
              disabled={size === TEXT_SIZES.length - 1}
              aria-label="Larger text"
            >
              <span aria-hidden className="text-lg font-semibold">
                A
              </span>
            </button>
          </div>

          <button
            type="button"
            className={iconButton}
            onClick={() => {
              setPlaying(false);
              window.scrollTo({ top: 0 });
            }}
            aria-label="Back to the top"
          >
            <ArrowUp aria-hidden className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
