// Transposing a chord sheet (FR-18, BR-18.10): every chord on a chord line moves by a number of
// semitones. Pure functions on the parsed lines; the stored sheet is never changed.
//
// Only chords the parser recognised are touched: lines of chords, and chords attached to words
// (ChordPro, `[Am]Hello`). Words, headings and labels stay as typed, so a chord name that merely
// appears in a line of words is not moved.

import { isValidKey } from './key';
import { isChordToken, type SheetLine } from './sheet';

/** Furthest shift either way: eleven semitones reach every key. */
export const TRANSPOSE_MAX = 11;

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
// The spelling the key picker uses (key.ts): the names most players read fastest.
const MIXED = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

/** How to write the notes that have two names. */
export type Spelling = 'sharp' | 'flat' | 'mixed';
const NAMES: Record<Spelling, readonly string[]> = { sharp: SHARP, flat: FLAT, mixed: MIXED };

const mod12 = (n: number) => ((n % 12) + 12) % 12;

/** `C` → 0 … `B` → 11; `Bb` and `A#` are both 10. */
function noteIndex(note: string): number {
  const accidental = note[1] === '#' ? 1 : note[1] === 'b' ? -1 : 0;
  return mod12((LETTERS[note[0] ?? ''] ?? 0) + accidental);
}

/**
 * The key a sheet lands in. Keys the picker knows (`G`, `F#m`, `Bb`) move and are spelled as the
 * picker spells them; anything else is returned as it is.
 */
export function transposeKey(key: string, semitones: number): string {
  if (!isValidKey(key) || mod12(semitones) === 0) return key;
  const minor = key.endsWith('m');
  const root = minor ? key.slice(0, -1) : key;
  return MIXED[mod12(noteIndex(root) + semitones)] + (minor ? 'm' : '');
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
  const major = mod12(noteIndex(root) + (minor ? 3 : 0));
  if (major === 0) return 'mixed';
  return major === 5 || major === 10 || major === 3 || major === 8 ? 'flat' : 'sharp';
}

function transposeNote(note: string, semitones: number, spelling: Spelling | null): string {
  // No key to go by: keep the writer's habit. A flat stays a flat, a sharp a sharp.
  const how = spelling ?? (note[1] === 'b' ? 'flat' : note[1] === '#' ? 'sharp' : 'mixed');
  return NAMES[how][mod12(noteIndex(note) + semitones)] ?? note;
}

/** `Am7` → `Bm7`, `G/B` → `A/C#`. The quality and extensions (`m7b5`, `sus4`) are kept. */
export function transposeChord(
  chord: string,
  semitones: number,
  spelling: Spelling | null,
): string {
  if (!isChordToken(chord)) return chord;
  const root = /^[A-G][#b]?/.exec(chord)?.[0] ?? '';
  const bass = /\/([A-G][#b]?)$/.exec(chord)?.[1];
  const middle = chord.slice(root.length, bass ? chord.length - bass.length - 1 : undefined);
  return (
    transposeNote(root, semitones, spelling) +
    middle +
    (bass ? `/${transposeNote(bass, semitones, spelling)}` : '')
  );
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
): string {
  let owed = 0;
  return line
    .split(/( +|[,()[\]]+)/)
    .map((part) => {
      if (part.startsWith(' ')) {
        if (owed > 0) {
          const cut = Math.min(owed, part.length - 1);
          owed -= cut;
          return part.slice(cut);
        }
        const pad = -owed;
        owed = 0;
        return part + ' '.repeat(pad);
      }
      const moved = transposeChord(part, semitones, spelling);
      owed += moved.length - part.length;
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
  return lines.map((line): SheetLine => {
    if (line.kind === 'chords') {
      return { kind: 'chords', text: transposeChordLine(line.text, semitones, spelling) };
    }
    if (line.kind === 'lyrics') {
      return {
        kind: 'lyrics',
        words: line.words.map((word) =>
          word.map((part) => ({
            // The same reader as for a line of chords, so "(Am)" and two chords on one spot move too.
            chord: part.chord ? transposeChordLine(part.chord, semitones, spelling) : '',
            text: part.text,
          })),
        ),
      };
    }
    return line;
  });
}
