'use client';

import { ChevronRight, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { chordNoteNames } from '@/lib/music/chord-name';
import {
  describeGuitarShape,
  guitarShapes,
  keyboardShape,
  type GuitarShape,
  type KeyboardShape,
} from '@/lib/music/chord-shapes';
import { cn } from '@/lib/utils';

export type Instrument = 'guitar' | 'keys';

// ---- Pictures ----------------------------------------------------------------------------------

const FRETS_SHOWN = 5;
const stringX = (string: number) => 14 + string * 10;
const fretY = (row: number) => 16 + row * 13;

/** A chord box: six strings, five frets, the thick line on top being the nut. */
function GuitarPicture({ shape, className }: { shape: GuitarShape; className?: string }) {
  const { frets, barre, baseFret } = shape;
  const rowY = (fret: number) => fretY(fret - baseFret) + 6.5;
  return (
    <svg
      viewBox="0 0 72 84"
      role="img"
      aria-label={`Guitar, ${describeGuitarShape(shape)}`}
      className={className}
    >
      <g stroke="currentColor" strokeOpacity={0.45}>
        {frets.map((_, s) => (
          <path key={s} d={`M${stringX(s)} ${fretY(0)}V${fretY(FRETS_SHOWN)}`} />
        ))}
        {Array.from({ length: FRETS_SHOWN + 1 }, (_, row) => (
          <path key={row} d={`M${stringX(0)} ${fretY(row)}H${stringX(5)}`} />
        ))}
      </g>
      {baseFret === 1 ? (
        <path
          d={`M${stringX(0) - 0.5} ${fretY(0) - 1}H${stringX(5) + 0.5}`}
          stroke="currentColor"
          strokeWidth={3}
        />
      ) : (
        <text x={7} y={rowY(baseFret) + 3.5} fontSize={10} textAnchor="middle" fill="currentColor">
          {baseFret}
        </text>
      )}
      {barre && (
        <path
          d={`M${stringX(barre.from)} ${rowY(barre.fret)}H${stringX(barre.to)}`}
          stroke="currentColor"
          strokeWidth={7}
          strokeLinecap="round"
        />
      )}
      {frets.map((fret, s) => {
        if (fret === null) {
          return (
            <path
              key={s}
              d={`M${stringX(s) - 2.5} 5l5 5m0-5l-5 5`}
              stroke="currentColor"
              strokeOpacity={0.7}
            />
          );
        }
        return fret === 0 ? (
          <circle key={s} cx={stringX(s)} cy={7.5} r={2.6} fill="none" stroke="currentColor" />
        ) : (
          <circle key={s} cx={stringX(s)} cy={rowY(fret)} r={4} fill="currentColor" />
        );
      })}
    </svg>
  );
}

const WHITE_KEYS = [0, 2, 4, 5, 7, 9, 11];
const HAS_BLACK_AFTER = new Set([0, 2, 5, 7, 9]);

/** A stretch of keyboard with the keys to press marked. Its colours stay a piano's in both themes. */
function KeyboardPicture({ shape, className }: { shape: KeyboardShape; className?: string }) {
  const pressed = new Set(shape.keys);
  const whites = Array.from({ length: shape.octaves * 7 }, (_, i) => ({
    key: Math.floor(i / 7) * 12 + (WHITE_KEYS[i % 7] ?? 0),
    x: i * 10 + 0.5,
  }));
  return (
    <svg
      viewBox={`0 0 ${whites.length * 10 + 1} 45`}
      role="img"
      aria-label="Keyboard"
      className={className}
    >
      {whites.map(({ key, x }) => (
        <g key={key}>
          <rect x={x} y={0.5} width={10} height={44} className="fill-zinc-50 stroke-zinc-500" />
          {pressed.has(key) && <circle cx={x + 5} cy={36.5} r={3.6} className="fill-zinc-900" />}
        </g>
      ))}
      {whites
        .filter(({ key }) => HAS_BLACK_AFTER.has(key % 12))
        .map(({ key, x }) => (
          <g key={key}>
            <rect x={x + 6.75} y={0.5} width={6.5} height={27} className="fill-zinc-900" />
            {pressed.has(key + 1) && (
              <circle cx={x + 10} cy={21} r={2.7} className="fill-zinc-50" />
            )}
          </g>
        ))}
    </svg>
  );
}

interface PictureProps {
  chord: string;
  instrument: Instrument;
  /** Which of the chord's guitar shapes; counts on past the last one. */
  choice: number;
  className?: string;
}

function ChordPicture({ chord, instrument, choice, className }: PictureProps) {
  const none = <span className="block py-3 text-xs text-muted-foreground">No shape known</span>;
  if (instrument === 'keys') {
    const keyboard = keyboardShape(chord);
    return keyboard ? <KeyboardPicture shape={keyboard} className={className} /> : none;
  }
  const shapes = guitarShapes(chord);
  const shape = shapes[choice % Math.max(1, shapes.length)];
  return shape ? <GuitarPicture shape={shape} className={className} /> : none;
}

// ---- Controls ----------------------------------------------------------------------------------

export function InstrumentSwitch({
  instrument,
  onChange,
}: {
  instrument: Instrument;
  onChange: (instrument: Instrument) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Shapes for"
      className="inline-flex shrink-0 overflow-hidden rounded-lg border border-border text-sm"
    >
      {(['guitar', 'keys'] as const).map((name) => (
        <button
          key={name}
          type="button"
          aria-pressed={instrument === name}
          onClick={() => onChange(name)}
          className={cn(
            // The outline is drawn inside: the rounded group would cut it off.
            'min-h-11 cursor-pointer px-3 -outline-offset-2 md:min-h-9',
            instrument === name
              ? 'bg-muted font-medium'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {name === 'guitar' ? 'Guitar' : 'Keys'}
        </button>
      ))}
    </div>
  );
}

/** More than any medley has; it keeps a sheet of endless made-up chords from freezing the page. */
const LISTED_MAX = 100;

interface ListProps {
  chords: readonly string[];
  instrument: Instrument;
  selected: string | null;
  choices: Readonly<Record<string, number>>;
  onSelect: (chord: string) => void;
  /** `grid` fills a panel and scrolls down; `row` is one line that scrolls sideways. */
  layout: 'grid' | 'row';
}

/** Every chord of the sheet once, with its shape. Also the way to them for a keyboard user. */
export function ChordList({ chords, instrument, selected, choices, onSelect, layout }: ListProps) {
  const list = useRef<HTMLUListElement>(null);

  // A chord tapped in the sheet comes into view here. Only the list scrolls: the page may be
  // scrolling by itself at that moment and must not jump.
  useEffect(() => {
    const box = list.current;
    const item = selected === null ? null : box?.querySelector('[aria-pressed="true"]');
    if (!box || !item) return;
    const outer = box.getBoundingClientRect();
    const inner = item.getBoundingClientRect();
    if (inner.top < outer.top) box.scrollTop -= outer.top - inner.top;
    else if (inner.bottom > outer.bottom) box.scrollTop += inner.bottom - outer.bottom;
    if (inner.left < outer.left) box.scrollLeft -= outer.left - inner.left;
    else if (inner.right > outer.right) box.scrollLeft += inner.right - outer.right;
  }, [selected, instrument]);

  const keys = instrument === 'keys';
  return (
    <ul
      ref={list}
      aria-label="Chords in this sheet"
      className={cn(
        layout === 'grid'
          ? cn('grid min-h-0 flex-1 content-start gap-1 overflow-y-auto', !keys && 'grid-cols-2')
          : 'flex gap-1 overflow-x-auto pb-1',
      )}
    >
      {chords.slice(0, LISTED_MAX).map((chord) => (
        <li key={chord} className={cn(layout === 'row' && 'shrink-0')}>
          <button
            type="button"
            aria-pressed={selected === chord}
            onClick={() => onSelect(chord)}
            className={cn(
              'w-full cursor-pointer rounded-lg border px-2 py-1.5 text-center -outline-offset-2 hover:bg-muted',
              selected === chord ? 'border-foreground' : 'border-transparent',
            )}
          >
            <span className="mb-1 block text-sm font-semibold">{chord}</span>
            <ChordPicture
              chord={chord}
              instrument={instrument}
              choice={choices[chord] ?? 0}
              className={cn(
                'mx-auto block',
                layout === 'grid' ? (keys ? 'w-44' : 'w-24') : keys ? 'w-32' : 'w-16',
              )}
            />
          </button>
        </li>
      ))}
    </ul>
  );
}

interface CardProps {
  chord: string;
  instrument: Instrument;
  choice: number;
  onAnotherShape: () => void;
  onClose: () => void;
  /** Given where the card stands alone; beside the panel's own switch it would be the second one. */
  onInstrument?: (instrument: Instrument) => void;
}

/** One chord: its shape, the notes in it, and the other places to play it. */
export function ChordCard({
  chord,
  instrument,
  choice,
  onAnotherShape,
  onClose,
  onInstrument,
}: CardProps) {
  const count = instrument === 'guitar' ? guitarShapes(chord).length : 0;
  return (
    <section aria-label={`Chord ${chord}`} className="flex items-center gap-3">
      <ChordPicture
        chord={chord}
        instrument={instrument}
        choice={choice}
        className={cn('shrink-0', instrument === 'keys' ? 'w-28' : 'w-20')}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg leading-tight font-semibold">{chord}</p>
            <p className="text-sm text-muted-foreground">
              <span className="sr-only">Notes: </span>
              {chordNoteNames(chord).join(' ')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close the chord"
            className={buttonVariants({ variant: 'ghost', size: 'icon' })}
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {onInstrument && <InstrumentSwitch instrument={instrument} onChange={onInstrument} />}
          {count > 1 && (
            <button
              type="button"
              onClick={onAnotherShape}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              <span className="sr-only">Another shape, now </span>
              <span className="tabular-nums">
                {(choice % count) + 1} of {count}
              </span>
              <ChevronRight aria-hidden className="size-4" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
