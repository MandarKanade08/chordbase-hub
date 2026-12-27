'use client';

import { ArrowUp, Check, Minus, Pause, Play, Plus, Timer } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { SCROLL_SPEEDS, fitSpeed, scrollStep, startScroll } from '@/lib/music/autoscroll';
import { isSameChord } from '@/lib/music/chord-name';
import { formatDuration } from '@/lib/music/duration';
import { chordsInSheet, pairLines, type SheetLine } from '@/lib/music/sheet';
import { TRANSPOSE_MAX, transposeChord, viewSheet } from '@/lib/music/transpose';
import { cn } from '@/lib/utils';
import { ChordCard, ChordList, InstrumentSwitch, type Instrument } from './chord-shapes';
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

// Phones get wrapped lines until the member chooses otherwise (BR-18.11): a line wider than the
// screen cannot be scrolled sideways with both hands on an instrument.
const NARROW_SCREEN = '(max-width: 639px)';

// From this width there is room for the shapes beside the sheet (BR-18.14).
const WIDE_SCREEN = '(min-width: 1024px)';

/** False on the server and for the first client render, so both render the same. */
function useScreen(query: string): boolean {
  const subscribeScreen = useCallback(
    (listener: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', listener);
      return () => media.removeEventListener('change', listener);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribeScreen,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

interface Props {
  songId: string;
  title: string;
  artist: string | null;
  details: SheetDetailValues;
  /** The song's length in seconds, when the band noted one: offers "fit to the song" (BR-18.12). */
  durationSeconds: number | null;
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
  durationSeconds,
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
  // Wrapped lines (BR-18.11), one choice for every sheet on this device: on by default on a
  // phone, off on a wide screen, and whatever the member chose once they have chosen.
  const narrow = useScreen(NARROW_SCREEN);
  const [wrapIndex, changeWrap] = useStoredIndex('chordbase.sheet.wrap', narrow ? 1 : 0, 1);
  const wrap = wrapIndex === 1;
  // The pace (BR-18.12), per song like the speed: 0 = the chosen speed, 1 = fit to the song.
  const [paceIndex, changePace] = useStoredIndex(`chordbase.sheet.pace.${songId}`, 0, 1);
  const fit = durationSeconds !== null && paceIndex === 1;

  // Chord shapes (BR-18.14), one choice for every sheet on this device: beside the sheet on a wide
  // screen, where they are on until switched off; a row above it on a smaller one.
  const wide = useScreen(WIDE_SCREEN);
  const [shapesIndex, changeShapes] = useStoredIndex('chordbase.sheet.shapes', wide ? 1 : 0, 1);
  const [instrumentIndex, changeInstrument] = useStoredIndex('chordbase.sheet.instrument', 0, 1);
  const instrument: Instrument = instrumentIndex === 1 ? 'keys' : 'guitar';
  const setInstrument = (name: Instrument) => changeInstrument(name === 'keys' ? 1 : -1);
  // The capo never changes the sheet by itself. A keyboard that plays along with the guitar needs
  // the chords as they sound, so with *Keys* a member can ask for them (BR-18.16), per song.
  const hasChords = useMemo(() => chordsInSheet(lines).length > 0, [lines]);
  const [soundingIndex, changeSounding] = useStoredIndex(
    `chordbase.sheet.sounding.${songId}`,
    0,
    1,
  );
  const canSound = hasChords && instrument === 'keys' && Boolean(details.capo);
  const sounding = canSound && soundingIndex === 1;
  const moved = shift + (sounding ? (details.capo ?? 0) : 0);

  const { lines: transposed, key: shownKey } = useMemo(
    () => viewSheet(lines, { key: details.key, capo: details.capo }, shift, sounding),
    [lines, details.key, details.capo, shift, sounding],
  );
  // Wrapping pairs each line of chords with the words under it, after transposing: the chords
  // are attached where they stand once they have moved.
  const shownLines = useMemo(() => (wrap ? pairLines(transposed) : transposed), [transposed, wrap]);
  const chords = useMemo(() => chordsInSheet(transposed), [transposed]);
  const shapes = hasChords && shapesIndex === 1;
  const panel = shapes && wide;

  // The chord whose shape is open. It is kept with the shift it was tapped at, so that it stays the
  // same chord of the song when the sheet moves under it.
  const [tapped, setTapped] = useState<{ chord: string; at: number } | null>(null);
  const current =
    tapped && tapped.at !== moved
      ? transposeChord(tapped.chord, moved - tapped.at)
      : (tapped?.chord ?? null);
  // By its exact name first: a sheet may hold both `A#` and `Bb`. The other spelling is for a sheet
  // that moved and is now spelled for its new key.
  const selected =
    current === null
      ? null
      : (chords.find((chord) => chord === current) ??
        chords.find((chord) => isSameChord(chord, current)) ??
        null);
  // Tapping the open chord closes it.
  const select = (chord: string) => setTapped(chord === selected ? null : { chord, at: moved });
  const onSheetClick = (event: ReactMouseEvent) => {
    const chord = (event.target as HTMLElement).closest<HTMLElement>('[data-chord]')?.dataset.chord;
    if (chord) select(chord);
  };
  // Which of a chord's guitar shapes is shown, for as long as the page is open.
  const [choices, setChoices] = useState<Record<string, number>>({});
  const card = selected !== null && (
    <ChordCard
      chord={selected}
      instrument={instrument}
      choice={choices[selected] ?? 0}
      onAnotherShape={() =>
        setChoices((prev) => ({ ...prev, [selected]: (prev[selected] ?? 0) + 1 }))
      }
      onClose={() => setTapped(null)}
      onInstrument={shapes ? undefined : setInstrument}
    />
  );
  const list = (layout: 'grid' | 'row') => (
    <ChordList
      chords={chords}
      instrument={instrument}
      selected={selected}
      choices={choices}
      onSelect={select}
      layout={layout}
    />
  );

  // The scroll itself: every frame the page is put where it should be by now (see autoscroll.ts).
  useEffect(() => {
    if (!playing) return;
    const fixed = SCROLL_SPEEDS[speed] ?? SCROLL_SPEEDS[DEFAULT_SPEED];
    const page = document.documentElement;
    let frame = 0;
    let state = startScroll(performance.now(), window.scrollY);
    const step = (now: number) => {
      // Fitted to the song, the speed comes from the height of the page as it is right now, so a
      // change of text size or of wrapping while it scrolls is taken along.
      const perSecond =
        fit && durationSeconds !== null
          ? fitSpeed(page.scrollHeight - window.innerHeight, durationSeconds)
          : fixed;
      state = scrollStep(state, now, window.scrollY, perSecond);
      window.scrollTo(0, state.position);
      if (window.innerHeight + window.scrollY >= page.scrollHeight - 1) {
        setPlaying(false); // the end of the sheet
        return;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, fit, durationSeconds]);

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

  // Escape closes the open chord.
  const open = selected !== null;
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTapped(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const iconButton = buttonVariants({ variant: 'outline', size: 'icon' });
  // A switch that is on is filled in the quiet colour and carries a tick: a state, not an action.
  const toggle = (on: boolean) =>
    cn(buttonVariants({ variant: 'outline', size: 'sm' }), on && 'bg-muted');

  return (
    <div className="min-h-dvh">
      <PlayHeader songId={songId} title={title} artist={artist} setlist={setlist} canEdit />

      <div
        className={cn(
          panel && 'mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_18rem] items-start',
        )}
      >
        {/* Room below the last line, so the end of the sheet can travel up the screen. */}
        <main
          id="main"
          className="mx-auto w-full max-w-3xl min-w-0 space-y-5 px-4 pt-5 pb-[55vh]"
          style={{ fontSize: `${TEXT_SIZES[size] ?? TEXT_SIZES[DEFAULT_SIZE]}px` }}
        >
          <SheetDetails details={{ ...details, key: shownKey }} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 font-sans text-sm">
            {hasChords && (
              <div role="group" aria-label="Transpose" className="flex items-center gap-1">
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
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => changeShift(-shift)}
                  >
                    As written
                  </Button>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={toggle(wrap)}
                aria-pressed={wrap}
                onClick={() => changeWrap(wrap ? -1 : 1)}
                title="Break lines at the edge of the screen; every chord stays over its place"
              >
                {wrap && <Check aria-hidden className="size-4" />}
                Wrap lines
              </button>
              {hasChords && (
                <button
                  type="button"
                  className={toggle(shapes)}
                  aria-pressed={shapes}
                  onClick={() => changeShapes(shapes ? -1 : 1)}
                  title="Show how to play the chords of this sheet"
                >
                  {shapes && <Check aria-hidden className="size-4" />}
                  Shapes
                </button>
              )}
              {canSound && (
                <button
                  type="button"
                  className={toggle(sounding)}
                  aria-pressed={sounding}
                  onClick={() => changeSounding(sounding ? -1 : 1)}
                  title="Show the chords as they sound with the capo, to play along on keys"
                >
                  {sounding && <Check aria-hidden className="size-4" />}
                  As it sounds
                </button>
              )}
              {durationSeconds !== null && (
                <button
                  type="button"
                  className={toggle(fit)}
                  aria-pressed={fit}
                  onClick={() => changePace(fit ? -1 : 1)}
                  title="Scroll at the pace that reaches the end of the sheet when the song ends"
                >
                  {fit && <Check aria-hidden className="size-4" />}
                  <span className="sr-only">Scroll to </span>
                  <span aria-hidden>Fit to </span>
                  <span className="sr-only">fit the song, </span>
                  {formatDuration(durationSeconds)}
                </button>
              )}
            </div>
          </div>
          {sounding && (
            <p className="font-sans text-sm text-muted-foreground">
              Chords as they sound with the capo on fret {details.capo}.
            </p>
          )}
          {shapes && !panel && (
            <section
              aria-label="Chord shapes"
              className="space-y-2 border-b border-border pb-3 font-sans"
            >
              <InstrumentSwitch instrument={instrument} onChange={setInstrument} />
              {list('row')}
            </section>
          )}
          {/* One listener for all chords; the list of shapes is the way in without a pointer. */}
          <div onClick={onSheetClick}>
            <SheetLines lines={shownLines} wrap={wrap} tap={{ selected }} />
          </div>
          <p className="pt-6 font-sans text-xs text-muted-foreground">
            Last changed by {lastChanged}
          </p>
        </main>
        {panel && (
          // Between the top bar and the controls at the bottom; only the list in it scrolls.
          <aside
            aria-label="Chord shapes"
            className="sticky top-13 flex h-[calc(100dvh-7.5rem)] flex-col border-l border-border px-4 pt-4"
          >
            <div className="flex items-center justify-between gap-2 pb-2">
              <h2 className="text-sm font-semibold">Chords</h2>
              <InstrumentSwitch instrument={instrument} onChange={setInstrument} />
            </div>
            {list('grid')}
            {card && <div className="border-t border-border py-3">{card}</div>}
          </aside>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        {/* Over the sheet, not in it: opening a chord must not move the page while it scrolls. */}
        {card && !panel && (
          <div className="mx-auto max-w-3xl border-b border-border px-4 py-2">{card}</div>
        )}
        {/* Sized so that all seven controls fit a 360 px wide phone at full tap-target size. */}
        <div
          role="toolbar"
          aria-label="Sheet controls"
          className="mx-auto flex max-w-3xl items-center justify-between gap-1 px-2 py-2 sm:gap-2 sm:px-3"
        >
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
              disabled={fit || speed === 0}
              aria-label="Slower"
            >
              <Minus aria-hidden className="size-4" />
            </button>
            <span
              className="flex w-5 justify-center text-center text-sm tabular-nums sm:w-16"
              aria-live="polite"
            >
              {fit ? (
                // The speed follows the song's length; the two buttons beside this rest.
                <>
                  <Timer aria-hidden className="size-4 sm:hidden" />
                  <span className="max-sm:sr-only">Fit to song</span>
                </>
              ) : (
                <>
                  <span className="max-sm:sr-only">Speed&nbsp;</span>
                  {speed + 1}
                </>
              )}
            </span>
            <button
              type="button"
              className={iconButton}
              onClick={() => changeSpeed(1)}
              disabled={fit || speed === SCROLL_SPEEDS.length - 1}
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
