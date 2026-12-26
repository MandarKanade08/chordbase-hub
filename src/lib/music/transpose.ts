// Transposing a chord sheet (FR-18, BR-18.10): every chord on a chord line moves by a number of
// semitones. Pure functions on the parsed lines; the stored sheet is never changed.
//
// Only chords the parser recognised are touched: lines of chords, and chords attached to words
// (ChordPro, `[Am]Hello`). Words, headings and labels stay as typed, so a chord name that merely
// appears in a line of words is not moved.

import { chordParts, mod12, notePitch, splitChordLine } from './chord-name';
import { isValidKey } from './key';
import { chordsAsTyped, type SheetLine } from './sheet';

/** Furthest shift either way: eleven semitones reach every key. */
export const TRANSPOSE_MAX = 11;

const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
// The spelling the key picker uses (key.ts): the names most players read fastest.
const MIXED = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

/** How to write the notes that have two names. */
export type Spelling = 'sharp' | 'flat' | 'mixed';
const NAMES: Record<Spelling, readonly string[]> = { sharp: SHARP, flat: FLAT, mixed: MIXED };

/**
 * The key a sheet lands in. Keys the picker knows (`G`, `F#m`, `Bb`) move and are spelled as the
 * picker spells them; anything else is returned as it is.
 */
export function transposeKey(key: string, semitones: number): string {
  if (!isValidKey(key) || mod12(semitones) === 0) return key;
  const minor = key.endsWith('m');
  const root = minor ? key.slice(0, -1) : key;
  return MIXED[mod12(notePitch(root) + semitones)] + (minor ? 'm' : '');
}

/**
 * Sharps or flats for the chords of a key: flat keys (F, Bb, Eb, Ab and their relatives) read
 * `Bb`, sharp keys read `A#`… C major and A minor take the picker's mix.
 */
export function spellingForKey(key: string): Spelling {
  if (!isValidKey(key)) return 'mixed';
  const minor = key.endsWith('m');
  const root = minor ? key.slice(0, -1) : key;
  if (root.endsWith('b')) return 'flat';
  if (root.endsWith('#')) return 'sharp';
  const major = mod12(notePitch(root) + (minor ? 3 : 0));
  if (major === 0) return 'mixed';
  return major === 5 || major === 10 || major === 3 || major === 8 ? 'flat' : 'sharp';
}

function transposeNote(note: string, semitones: number, spelling: Spelling | null): string {
  const sign = note[1];
  // No key to go by: keep the writer's habit. A flat stays a flat, a sharp a sharp.
  const habit =
    sign === 'b' || sign === '♭' ? 'flat' : sign === '#' || sign === '♯' ? 'sharp' : 'mixed';
  return NAMES[spelling ?? habit][mod12(notePitch(note) + semitones)] ?? note;
}

const TYPESET = /[♯♭]/;

/**
 * `Am7` → `Bm7`, `G/B` → `A/C#`. The quality and extensions (`m7b5`, `sus4`) are kept. With
 * `typeset` the notes are written with ♯ and ♭, as the chord itself does unless told otherwise.
 */
export function transposeChord(
  chord: string,
  semitones: number,
  spelling: Spelling | null,
  typeset = TYPESET.test(chord),
): string {
  const parts = chordParts(chord);
  if (!parts) return chord;
  const move = (note: string) => {
    const moved = transposeNote(note, semitones, spelling);
    return typeset ? moved.replace('#', '♯').replace(/b$/, '♭') : moved;
  };
  const star = parts.bass ? (/\*+$/.exec(parts.middle)?.[0] ?? '') : '';
  const middle = parts.middle.slice(0, parts.middle.length - star.length);
  return move(parts.root) + middle + (parts.bass ? `/${move(parts.bass)}${star}` : '');
}

/**
 * A chord line, moved. Chords written above words must stay above them, so when a chord gets
 * longer or shorter (`C` → `C#`) the spaces after it give or take the difference, as far as
 * there are spaces to take: two chords never run together.
 */
export function transposeChordLine(
  line: string,
  semitones: number,
  spelling: Spelling | null,
  typeset?: boolean,
): string {
  let owed = 0;
  return splitChordLine(line)
    .map(({ text, kind }) => {
      if (kind === 'gap') {
        if (owed > 0) {
          const cut = Math.min(owed, text.length - 1);
          owed -= cut;
          return text.slice(cut);
        }
        const pad = -owed;
        owed = 0;
        return text + ' '.repeat(pad);
      }
      if (kind === 'mark') return text;
      const moved = transposeChord(text, semitones, spelling, typeset);
      owed += moved.length - text.length;
      return moved;
    })
    .join('');
}

/**
 * The sheet moved by `semitones`. With the sheet's key known the chords are spelled for the key
 * it lands in; without it each chord keeps its own sharps or flats.
 */
export function transposeSheet(
  lines: SheetLine[],
  semitones: number,
  key: string | null,
): SheetLine[] {
  if (mod12(semitones) === 0) return lines;
  const spelling = key && isValidKey(key) ? spellingForKey(transposeKey(key, semitones)) : null;
  // One sheet, one way of writing: where one chord has a ♭, a chord that gains one gets it too.
  const typeset = chordsAsTyped(lines).some((text) => TYPESET.test(text));
  return lines.map((line): SheetLine => {
    if (line.kind === 'chords') {
      return { kind: 'chords', text: transposeChordLine(line.text, semitones, spelling, typeset) };
    }
    if (line.kind === 'lyrics') {
      return {
        kind: 'lyrics',
        words: line.words.map((word) =>
          word.map((part) => ({
            // The same reader as for a line of chords, so "(Am)" and two chords on one spot move too.
            chord: part.chord ? transposeChordLine(part.chord, semitones, spelling, typeset) : '',
            text: part.text,
          })),
        ),
      };
    }
    return line;
  });
}
