// Chord shapes for guitar and keyboard (FR-18, BR-18.14, ADR-0028). Worked out from the chord's
// name each time, so there is nothing to store and a transposed sheet always has matching shapes.
// Pure functions, no library, no table to download.
//
// Guitar: the shapes players know come first, from two short tables (open chords, and barre
// shapes that move along the neck). Whatever the tables do not hold is found by searching the
// neck for shapes that hold the right notes and that four fingers can reach.

import { mod12, readChord, type ChordNotes } from './chord-name';

/** Standard tuning, lowest string first: E A D G B E. */
const STRINGS = [4, 9, 2, 7, 11, 4] as const;

/** One string: `null` = not played, 0 = open, otherwise the fret. */
export type Fret = number | null;

export interface GuitarShape {
  /** Six strings, lowest first. */
  frets: Fret[];
  /** One finger across several strings; `from` and `to` count strings from 0, the lowest. */
  barre: { fret: number; from: number; to: number } | null;
  /** The fret at the top of the picture: 1 for a shape that fits at the nut. */
  baseFret: number;
}

/** Shapes offered per chord, the most usual first. */
const SHAPES_PER_CHORD = 3;
/** Frets a hand spans, and frets a picture shows. */
const REACH = 4;

// Open chords by root and notes: "0:0,4,7" is C major (root C, then semitones above it).
const OPEN_SHAPES: Record<string, string> = {
  '0:0,4,7': 'x32010',
  '2:0,4,7': 'xx0232',
  '4:0,4,7': '022100',
  '7:0,4,7': '320003',
  '9:0,4,7': 'x02220',
  '2:0,3,7': 'xx0231',
  '4:0,3,7': '022000',
  '9:0,3,7': 'x02210',
  '0:0,4,7,10': 'x32310',
  '2:0,4,7,10': 'xx0212',
  '4:0,4,7,10': '020100',
  '7:0,4,7,10': '320001',
  '9:0,4,7,10': 'x02020',
  '11:0,4,7,10': 'x21202',
  '2:0,3,7,10': 'xx0211',
  '4:0,3,7,10': '022030',
  '9:0,3,7,10': 'x02010',
  '0:0,4,7,11': 'x32000',
  '2:0,4,7,11': 'xx0222',
  '5:0,4,7,11': 'xx3210',
  '7:0,4,7,11': '320002',
  '9:0,4,7,11': 'x02120',
  '0:0,5,7': 'x33011',
  '2:0,5,7': 'xx0233',
  '4:0,5,7': '022200',
  '7:0,5,7': '330013',
  '9:0,5,7': 'x02230',
  '0:0,2,7': 'x30013',
  '2:0,2,7': 'xx0230',
  '9:0,2,7': 'x02200',
  '2:0,7': 'xx023x',
  '4:0,7': '022xxx',
  '9:0,7': 'x022xx',
  '0:0,2,4,7': 'x32030',
  '2:0,5,7,10': 'xx0213',
  '7:0,5,7,10': '330011',
  '9:0,5,7,10': 'x02030',
  '4:0,5,7,10': '020200',
  '4:0,4,7,11': '021100',
  '4:0,2,7': '024400',
  '5:0,2,7': 'xx3011',
  '7:0,2,7': '300033',
  '2:0,3,6,10': 'xx0111',
  '4:0,2,4,7,10': '020102',
  '7:0,2,4,7,10': '320201',
  '9:0,2,4,7,10': 'x02423',
};

// Shapes that move along the neck, each written at some fret: first with the root on the lowest
// string, then with the root on the next one. The fret of the root there says how far to move.
const MOVABLE_SHAPES: Record<string, readonly (string | null)[]> = {
  '0,4,7': ['022100', 'x02220'],
  '0,3,7': ['022000', 'x02210'],
  '0,7': ['022xxx', 'x022xx'],
  '0,4,7,10': ['020100', 'x02020'],
  '0,3,7,10': ['020000', 'x02010'],
  '0,4,7,11': ['0x110x', 'x02120'],
  '0,5,7': ['022200', 'x02230'],
  '0,2,7': [null, 'x02200'],
  '0,5,7,10': ['020200', 'x02030'],
  '0,3,6,10': ['2x221x', 'x0101x'],
  '0,3,6': [null, 'x0121x'],
  '0,3,6,9': [null, 'x2313x'],
  '0,2,4,7,10': ['131213', 'x2122x'],
  '0,2,3,7,10': ['020002', null],
  '0,3,4,7,10': [null, 'x2123x'],
};
/** A barre higher than this is hard to read and to play; a lower shape always exists. */
const HIGHEST_ROOT_FRET = 10;

const fromText = (text: string, up = 0): Fret[] =>
  [...text].map((char) => (char === 'x' ? null : Number(char) + up));

const pressed = (frets: readonly Fret[]) => frets.filter((f): f is number => f !== null && f > 0);

/** How a hand holds the shape: the fingers it takes, and the one laid across several strings. */
function hold(frets: readonly Fret[]): { fingers: number; barre: GuitarShape['barre'] } {
  const down = pressed(frets);
  const lowest = Math.min(...down);
  const from = frets.indexOf(lowest);
  const to = frets.lastIndexOf(lowest);
  const atLowest = down.filter((fret) => fret === lowest).length;
  // One finger can lie across the neck when no string it would cover rings open or is skipped,
  // and it is worth it when fingers would run out, or for three strings side by side.
  const possible =
    atLowest > 1 &&
    frets.every((fret, s) => s < from || (fret !== 0 && (fret !== null || s > to))) &&
    (down.length > 4 || atLowest > 2);
  return possible
    ? { fingers: down.length - atLowest + 1, barre: { fret: lowest, from, to } }
    : { fingers: down.length, barre: null };
}

function toShape(frets: Fret[]): GuitarShape {
  const down = pressed(frets);
  const highest = Math.max(0, ...down);
  return {
    frets,
    barre: hold(frets).barre,
    baseFret: highest <= REACH ? 1 : Math.min(...down),
  };
}

const lowestFret = (frets: readonly Fret[]) => Math.min(...pressed(frets), 99);

/** The shapes players know for this chord, or none. A slash chord has none here: its bass decides. */
function knownShapes(chord: ChordNotes): Fret[][] {
  if (chord.bass !== chord.root) return [];
  const notes = chord.tones
    .map((tone) => tone.interval)
    .sort((a, b) => a - b)
    .join();
  const open = OPEN_SHAPES[`${chord.root}:${notes}`];
  const moved: Fret[][] = [];
  (MOVABLE_SHAPES[notes] ?? []).forEach((text, string) => {
    if (text === null) return;
    const fret = mod12(chord.root - (STRINGS[string] ?? 0)) || 12;
    if (fret <= HIGHEST_ROOT_FRET) moved.push(fromText(text, fret - Number(text[string])));
  });
  moved.sort((a, b) => lowestFret(a) - lowestFret(b));
  return open ? [fromText(open), ...moved] : moved;
}

/** Every shape within reach that sounds this chord and nothing else, the easiest first. */
function searchShapes(chord: ChordNotes): Fret[][] {
  const allowed = new Set(chord.tones.map((tone) => tone.pitch));
  const needed = chord.tones
    .filter((tone) => !chord.optional.has(tone.interval))
    .map((tone) => tone.pitch);
  const strings = Math.min(4, allowed.size + 1);
  const found = new Map<string, { frets: Fret[]; effort: number; tidy: boolean }>();

  const keep = (frets: readonly Fret[]) => {
    const id = frets.join();
    if (found.has(id)) return;
    const sounding = frets.flatMap((fret, s) =>
      fret === null ? [] : [mod12((STRINGS[s] ?? 0) + fret)],
    );
    if (sounding.length < strings || !needed.every((pitch) => sounding.includes(pitch))) return;
    const { fingers, barre } = hold(frets);
    if (fingers > 4) return;
    const down = pressed(frets);
    const low = down.length > 0 ? Math.min(...down) : 0;
    const high = Math.max(0, ...down);
    const first = frets.findIndex((fret) => fret !== null);
    const last = frets.findLastIndex((fret) => fret !== null);
    const skipped = frets.slice(first, last).filter((fret) => fret === null).length;
    const open = frets.includes(0);
    const missing = [...allowed].filter((pitch) => !sounding.includes(pitch)).length;
    // What makes a shape hard, weighed so that the shapes players choose come out first.
    const effort =
      fingers * 1.1 +
      (barre ? 1.2 : 0) +
      (high - low) * 0.9 +
      Math.max(0, low - 1) * 0.55 +
      skipped * 3.2 +
      (5 - last) * 1.3 +
      missing * 1.6 -
      sounding.length * 0.75 +
      (open && low > REACH ? 3 : 0) -
      (open && high <= 3 ? 1.2 : 0);
    // No string skipped in the middle, no open string ringing beside a hand far up the neck.
    found.set(id, { frets: [...frets], effort, tidy: skipped === 0 && !(open && low > 3) });
  };

  for (let position = 1; position <= HIGHEST_ROOT_FRET + 1; position += 1) {
    const choices = STRINGS.map((string) => {
      const frets = [0];
      for (let fret = position; fret < position + REACH; fret += 1) frets.push(fret);
      return frets.map((fret) => ({ fret, pitch: mod12(string + fret) }));
    });
    const shape: Fret[] = [];
    const next = (string: number, started: boolean, skipped: number) => {
      if (string === STRINGS.length) {
        if (started) keep(shape);
        return;
      }
      // Leave the string out: at most three below the bass note, and two above it.
      if (started ? skipped < 2 : string < 3) {
        shape.push(null);
        next(string + 1, started, started ? skipped + 1 : 0);
        shape.pop();
      }
      for (const { fret, pitch } of choices[string] ?? []) {
        // The first string played carries the bass note; above it only notes of the chord.
        if (started ? !allowed.has(pitch) : pitch !== chord.bass) continue;
        shape.push(fret);
        next(string + 1, true, skipped);
        shape.pop();
      }
    };
    next(0, false, 0);
  }
  const all = [...found.values()].sort((a, b) => a.effort - b.effort);
  const tidy = all.filter((shape) => shape.tidy);
  return (tidy.length > 0 ? tidy : all).map((shape) => shape.frets);
}

// The same few chords come back on every line and every redraw. Bounded: a page shows dozens.
const remembered = new Map<string, GuitarShape[]>();
const REMEMBERED_MAX = 500;

/**
 * Up to three ways to play a chord on a guitar in standard tuning, the usual one first and each in
 * another place on the neck. Empty when the name is not understood.
 */
export function guitarShapes(chord: string): GuitarShape[] {
  const known = remembered.get(chord);
  if (known) return known;
  const notes = readChord(chord);
  const chosen: Fret[][] = [];
  if (notes) {
    chosen.push(...knownShapes(notes).slice(0, SHAPES_PER_CHORD));
    if (chosen.length < SHAPES_PER_CHORD) {
      for (const frets of searchShapes(notes)) {
        const place = lowestFret(frets);
        if (chosen.some((other) => Math.abs(lowestFret(other) - place) < 2)) continue;
        chosen.push(frets);
        if (chosen.length === SHAPES_PER_CHORD) break;
      }
    }
  }
  const shapes = chosen.map(toShape);
  if (remembered.size >= REMEMBERED_MAX) remembered.clear();
  remembered.set(chord, shapes);
  return shapes;
}

/** The shape in words, for a screen reader: "lowest string first: not played, 3, 2, open, 1, open". */
export function describeGuitarShape(shape: GuitarShape): string {
  const strings = shape.frets.map((fret) =>
    fret === null ? 'not played' : fret === 0 ? 'open' : String(fret),
  );
  return `lowest string first: ${strings.join(', ')}`;
}

export interface KeyboardShape {
  /** Keys to press, counted from a C: 0 = C, 12 = the next C. Lowest first. */
  keys: number[];
  /** How many octaves to draw: two, so that all pictures have one scale, or three if needed. */
  octaves: number;
}

/**
 * The keys of a chord in close position: the root lowest and the rest above it, with 9ths, 11ths
 * and 13ths on top where they are heard. Over another note of the chord (`C/E`) it is the inversion
 * a hand would take: E G C. Over a note from outside (`C/D`) that note stands below the chord. `null` when the name is
 * not understood.
 */
export function keyboardShape(chord: string): KeyboardShape | null {
  const notes = readChord(chord);
  if (!notes) return null;
  const keys = new Set<number>([notes.bass]);
  // The chord sits above its bass: from the root, or from the next root up when the bass is higher.
  const start = notes.root < notes.bass ? notes.root + 12 : notes.root;
  const inverted =
    notes.bass !== notes.root && notes.tones.some((tone) => tone.pitch === notes.bass);
  for (const { interval, degree, pitch } of notes.tones) {
    if (pitch === notes.bass) continue;
    if (inverted) {
      keys.add(notes.bass + mod12(pitch - notes.bass));
      continue;
    }
    const upper = /(?:9|11|13)$/.test(degree);
    keys.add(start + interval + (upper ? 12 : 0));
  }
  const sorted = [...keys].sort((a, b) => a - b);
  // Three octaves are as much as a small picture can show: what is higher moves down one.
  const fitting = [...new Set(sorted.map((key) => (key > 35 ? key - 12 : key)))].sort(
    (a, b) => a - b,
  );
  return { keys: fitting, octaves: Math.max(2, Math.floor(Math.max(...fitting) / 12) + 1) };
}
