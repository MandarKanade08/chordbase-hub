// Reading chord names (FR-18, ADR-0028): which pieces of a line are chords, and which notes a
// chord is made of. One reader for everything that needs to know: recognising a line of chords,
// transposing it, and drawing the shape of a chord. Pure functions, no library.

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export const mod12 = (n: number) => ((n % 12) + 12) % 12;

/** `C` → 0 … `B` → 11; `Bb`, `B♭` and `A#` are all 10. */
export function notePitch(note: string): number {
  const sign = note[1];
  const accidental = sign === '#' || sign === '♯' ? 1 : sign === 'b' || sign === '♭' ? -1 : 0;
  return mod12((LETTERS[note[0] ?? ''] ?? 0) + accidental);
}

// One thing added to a chord: sus4, add9, b5, #9, maj7, alt …
const EXTENSION = '(?:(?:maj|Maj|MAJ|min|dim|aug|sus|add|no|alt|M|b|#|\\+|-|[Δ∆])\\d{0,2})';
// A chord as people write it: C, F#m, Bb, Am7, Cmaj7, Dsus4, G/B, C#m7b5, E7#9, A5, Bdim, F+,
// and the longer spellings of chord sites and song books: C6/9, C7(b9), Cm(maj7), Cø, CΔ7, C7alt.
// Every alternative starts differently, so reading is linear.
const CHORD = new RegExp(
  '^[A-G][#b]?' + // root
    '(?:maj|Maj|MAJ|min|dim|dom(?=\\d)|aug|sus|add|m|M|\\+|[°º]|[øØ]|[Δ∆])?' + // quality
    '(?:6/9|\\d{0,2})' + // 7, 9, 11, 13, 5, 6
    `(?:${EXTENSION}|\\((?:${EXTENSION}|6|9|11|13)(?:,?${EXTENSION})*\\))*` +
    '(?:/(?:maj|M)7)?' + // Cm/maj7
    '(?:/[A-G][#b]?)?$', // slash bass
);

/** Longer than any chord name; keeps every later step short on hostile input. */
const CHORD_MAX_LENGTH = 24;

/**
 * A chord name in plain letters: `B♭` → `Bb`, and without the star that points to a remark at the
 * end of a sheet (`G*`). What is not a chord comes back changed in the same way.
 */
export function plainChord(token: string): string {
  return token
    .replace(/♯/g, '#')
    .replace(/♭/g, 'b')
    .replace(/\*{1,3}$/, '');
}

/** `Am`, `F#m7`, `G/B`, `C7(b9)`… but not a word. */
export function isChordToken(token: string): boolean {
  // `E--0--2--` is a string of a guitar tab, not an E.
  return token.length <= CHORD_MAX_LENGTH && !token.includes('--') && CHORD.test(plainChord(token));
}

/** A stretch of a line: a chord, or anything between chords (spaces, bars, brackets). */
export interface LinePiece {
  text: string;
  kind: 'chord' | 'gap' | 'mark';
}

/** Whether a comma belongs to the chord it stands in (`C7(#9,b13)`) or separates two (`(Am,G)`). */
const continuesChord = (rest: string) => /^,(?:[#b♯♭+-]\d|add|sus|no)/.test(rest);

/**
 * Cut a line at its chords. Joined together the pieces are the line again, character for
 * character. `gap` is white space; `mark` is all the rest: brackets and commas around a chord,
 * bar lines, and words when it is no line of chords.
 */
export function splitChordLine(line: string): LinePiece[] {
  const pieces: LinePiece[] = [];
  const add = (text: string, kind: LinePiece['kind']) => {
    if (text !== '') pieces.push({ text, kind });
  };
  for (const run of line.split(/(\s+)/)) {
    if (run === '') continue;
    if (/^\s/.test(run)) {
      add(run, 'gap');
      continue;
    }
    let from = 0;
    let open = 0;
    for (let i = 0; i <= run.length; i += 1) {
      const char = run[i];
      if (char === '(') open += 1;
      else if (char === ')') open -= 1;
      const ends =
        char === undefined ||
        (char === ',' && !(open > 0 && continuesChord(run.slice(i, i + CHORD_MAX_LENGTH))));
      if (!ends) continue;
      addPiece(run.slice(from, i), add);
      if (char === ',') add(',', 'mark');
      from = i + 1;
    }
  }
  return pieces;
}

/** One piece without spaces: the brackets put around a chord are marks, its own are part of it. */
function addPiece(piece: string, add: (text: string, kind: LinePiece['kind']) => void): void {
  let start = 0;
  while (piece[start] === '(' || piece[start] === '[') start += 1;
  let balance = 0;
  for (let i = start; i < piece.length; i += 1) {
    if (piece[i] === '(') balance += 1;
    else if (piece[i] === ')') balance -= 1;
  }
  let end = piece.length;
  while (end > start && (piece[end - 1] === ']' || (piece[end - 1] === ')' && balance < 0))) {
    if (piece[end - 1] === ')') balance += 1;
    end -= 1;
  }
  const core = piece.slice(start, end);
  add(piece.slice(0, start), 'mark');
  add(core, isChordToken(core) ? 'chord' : 'mark');
  add(piece.slice(end), 'mark');
}

/** A chord name taken apart: `C#m7/G#` → root `C#`, middle `m7`, bass `G#`. */
export interface ChordParts {
  root: string;
  middle: string;
  bass: string | null;
}

/** The parts of a chord as typed (a `♭` stays a `♭`), or `null` for anything else. */
export function chordParts(token: string): ChordParts | null {
  if (!isChordToken(token)) return null;
  const root = /^[A-G][#b♯♭]?/.exec(token)?.[0] ?? '';
  const slash = /\/([A-G][#b♯♭]?)(\**)$/.exec(token);
  if (!slash) return { root, middle: token.slice(root.length), bass: null };
  // The star of `G/B*` stays with the middle: it says nothing about the bass note.
  const middle = token.slice(root.length, slash.index) + (slash[2] ?? '');
  return { root, middle, bass: slash[1] ?? null };
}

/** The same chord, whichever way its notes are spelled: `A#m7` and `Bbm7`. */
export function isSameChord(a: string, b: string): boolean {
  const x = chordParts(plainChord(a));
  const y = chordParts(plainChord(b));
  if (!x || !y) return a === b;
  return (
    notePitch(x.root) === notePitch(y.root) &&
    x.middle === y.middle &&
    notePitch(x.bass ?? x.root) === notePitch(y.bass ?? y.root)
  );
}

// ---- The notes of a chord ----------------------------------------------------------------------

export interface ChordTone {
  /** Semitones above the root, 0 to 11. */
  interval: number;
  /** The note's place in the chord, as musicians name it: `1`, `b3`, `5`, `b7`, `#11`. */
  degree: string;
  /** 0 = C … 11 = B. */
  pitch: number;
}

export interface ChordNotes {
  /** Pitch of the root and of the lowest note; the same unless the chord has a slash. */
  root: number;
  bass: number;
  tones: ChordTone[];
  /** Intervals a guitar may leave out when there are more notes than fingers. */
  optional: ReadonlySet<number>;
}

const FIFTHS: Record<string, number> = { 5: 7, 9: 2, 11: 5, 13: 9 };

/**
 * The notes of a chord, or `null` when the name is no chord or says something this reader does
 * not know (the caller then shows no shape, rather than a wrong one).
 */
export function readChord(token: string): ChordNotes | null {
  const parts = chordParts(plainChord(token));
  if (!parts) return null;
  let rest = parts.middle
    .replace(/\((\d+)/g, '(add$1') // C7(13) = C7 with a 13
    .replace(/[(),]/g, '')
    .replace('6/9', '69')
    .replace(/\/(?:maj|M)7$/, 'maj7')
    .replace(/M(?:aj|AJ)/g, 'maj');
  const take = (pattern: RegExp): string | null => {
    const found = pattern.exec(rest)?.[0];
    if (found === undefined) return null;
    rest = rest.slice(found.length);
    return found;
  };

  const tones = new Map<number, string>([
    [0, '1'],
    [4, '3'],
    [7, '5'],
  ]);
  const swap = (from: number, to: number, degree: string) => {
    tones.delete(from);
    tones.set(to, degree);
  };

  // The quality.
  let minor = false;
  let major7 = false;
  if (take(/^(?:[øØ]7?|m(?:in)?7b5)/)) {
    minor = true;
    swap(4, 3, 'b3');
    swap(7, 6, 'b5');
    tones.set(10, 'b7');
  } else if (take(/^(?:dim|[°º])/)) {
    swap(4, 3, 'b3');
    swap(7, 6, 'b5');
    if (take(/^7/)) tones.set(9, 'bb7');
  } else if (take(/^(?:aug|\+(?!5|11|13))/)) {
    swap(7, 8, '#5');
  } else if (take(/^(?:min|m(?!aj)|-(?!5))/)) {
    minor = true;
    swap(4, 3, 'b3');
  }
  if (take(/^(?:maj|M)/)) major7 = true;
  else if (take(/^[Δ∆]/)) {
    major7 = true;
    tones.set(11, '7');
  } else take(/^dom/);

  // The number.
  const number = take(/^(?:69|13|11|9|7|6|5|4|2)/);
  if (number === '5') {
    tones.delete(4);
    tones.delete(3);
  } else if (number === '2') swap(4, 2, '9');
  else if (number === '4') swap(4, 5, '4');
  else if (number === '6' || number === '69') {
    tones.set(9, '6');
    if (number === '69') tones.set(2, '9');
  } else if (number) {
    tones.set(major7 ? 11 : 10, major7 ? '7' : 'b7');
    if (number !== '7') tones.set(2, '9');
    if (number === '13') tones.set(9, '13');
    if (number === '11') {
      tones.set(5, '11');
      // The major third rubs against the 11th, so it is left out as players do.
      if (!minor) tones.delete(4);
    }
  }

  // Everything after it.
  for (;;) {
    const added = take(
      /^(?:sus2sus4|sus24|sus2|sus4|sus|alt|add[b#]?(?:2|4|6|9|11|13)|no3|no5|maj7|M7|[b#+-](?:5|9|11|13)|\+)/,
    );
    if (added === null) break;
    if (added.startsWith('sus')) {
      tones.delete(4);
      tones.delete(3);
      if (added.includes('2')) tones.set(2, '9');
      if (added !== 'sus2') tones.set(5, '4');
    } else if (added === 'alt') {
      tones.set(10, 'b7');
      swap(7, 8, '#5');
      tones.set(3, '#9');
    } else if (added === 'no3') {
      tones.delete(4);
      tones.delete(3);
    } else if (added === 'no5') tones.delete(7);
    else if (added === 'maj7' || added === 'M7') tones.set(11, '7');
    else if (added === '+') swap(7, 8, '#5');
    else {
      const [, sign = '', digits = ''] = /^(?:add)?([b#+-]?)(\d+)$/.exec(added) ?? [];
      const degree = { 2: '9', 4: '11', 6: '13' }[digits] ?? digits;
      const natural = FIFTHS[degree] ?? 0;
      if (sign === '') tones.set(natural, degree);
      else {
        const sharp = sign === '#' || sign === '+';
        // `C7b5` has no plain fifth beside the flat one; `C9b9` no plain ninth.
        if (tones.get(natural) === degree) tones.delete(natural);
        tones.set(mod12(natural + (sharp ? 1 : -1)), (sharp ? '#' : 'b') + degree);
      }
    }
  }
  if (rest !== '') return null;

  const root = notePitch(parts.root);
  const optional = new Set<number>();
  if (tones.size >= 4 && tones.get(7) === '5') optional.add(7);
  if (number === '11' || number === '13') optional.add(2);
  return {
    root,
    bass: parts.bass ? notePitch(parts.bass) : root,
    tones: [...tones].map(([interval, degree]) => ({
      interval,
      degree,
      pitch: mod12(root + interval),
    })),
    optional,
  };
}

const SCALE = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
const SIMPLE = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

/**
 * The notes of a chord by name, lowest place first and spelled from its root: `Cm7` is C Eb G Bb,
 * never D#. A note that would need a double sharp or flat gets its everyday name.
 */
export function chordNoteNames(token: string): string[] {
  const parts = chordParts(plainChord(token));
  const notes = readChord(token);
  if (!parts || !notes) return [];
  const place = (degree: string) => Number(degree.replace(/^[b#]+/, ''));
  const names = [...notes.tones]
    .sort((x, y) => place(x.degree) - place(y.degree))
    .map((tone) => {
      const steps = SCALE.indexOf(parts.root[0] as (typeof SCALE)[number]) + place(tone.degree) - 1;
      const letter = SCALE[steps % 7] ?? 'C';
      const off = mod12(tone.pitch - notePitch(letter) + 6) - 6;
      if (off === 0) return letter;
      if (off === 1) return `${letter}#`;
      if (off === -1) return `${letter}b`;
      return SIMPLE[tone.pitch] ?? letter;
    });
  const bass = parts.bass;
  if (!bass || names.some((name) => notePitch(name) === notes.bass)) return names;
  return [bass, ...names];
}
