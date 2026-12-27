// Transposing a chord sheet (FR-18, BR-18.10): every chord on a chord line moves by a number of
// semitones. Pure functions on the parsed lines; the stored sheet is never changed.
//
// Only chords the parser recognised are touched: lines of chords, and chords attached to words
// (ChordPro, `[Am]Hello`). Words, headings and labels stay as typed, so a chord name that merely
// appears in a line of words is not moved.

import { chordParts, mod12, notePitch, splitChordLine } from './chord-name';
import { chordsAsTyped, type SheetLine } from './sheet';
import { guessKey, isDiminished, isSoundingKey, readKey, type Tonic } from './sheet-key';

/** Furthest shift either way: eleven semitones reach every key. */
export const TRANSPOSE_MAX = 11;

// The names most players read fastest, as the key picker has them (key.ts).
const EVERYDAY = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
const LETTERS = 'CDEFGAB';

/** Names for the twelve notes, C first. A diminished chord may need another name than the rest. */
export interface Spelling {
  names: readonly string[];
  diminished: readonly string[];
}

function keyName({ pitch, minor }: Tonic): string {
  // G# minor has five sharps; nobody writes A flat minor with its seven flats.
  if (minor) return pitch === 8 ? 'G#m' : `${EVERYDAY[pitch]}m`;
  return EVERYDAY[pitch] ?? 'C';
}

/**
 * The key a sheet lands in. Keys the picker knows (`G`, `F#m`, `Bb`) move and take their common
 * name; anything else is returned as it is.
 */
export function transposeKey(key: string, semitones: number): string {
  const from = readKey(key);
  if (!from || mod12(semitones) === 0) return key;
  return keyName({ ...from, pitch: mod12(from.pitch + semitones) });
}

// The notes with a sign, a fifth apart, from the flattest to the sharpest; C stands at 6.
const FIFTHS = 'Gb Db Ab Eb Bb F C G D A E B F# C# G# D# A#'.split(' ');

/**
 * How the chords of a key are written: the twelve notes nearest to it in the circle of fifths. So
 * the notes of the key have their own names (`F#` in E, `Gb` only where the key has it or borrows
 * it), and the usual chords from outside it as well: `Bb` in C, `Db` in F, `G#` in A minor. A
 * diminished chord from outside leads up into the next one: `G#dim` before Am.
 */
export function spellingForKey(key: string): Spelling {
  const tonic = readKey(key);
  if (!tonic) return { names: EVERYDAY, diminished: EVERYDAY };
  const at = FIFTHS.indexOf(tonic.minor ? key.slice(0, -1) : key);
  const names: string[] = [...EVERYDAY];
  const diminished: string[] = [...EVERYDAY];
  // Keys nobody writes (E#, Cb) are not in the row and keep the everyday names.
  if (at < 0) return { names, diminished };
  const [first, scale] = tonic.minor ? [at - 6, at - 4] : [at - 4, at - 1];
  for (let i = Math.max(first, 0); i < Math.min(first + 12, FIFTHS.length); i += 1) {
    const name = FIFTHS[i] ?? 'C';
    const pitch = notePitch(name);
    names[pitch] = name;
    const outside = i < scale || i > scale + 6;
    diminished[pitch] = outside && name.endsWith('b') ? sharpName(pitch) : name;
  }
  return { names, diminished };
}

const sharpName = (pitch: number) => FIFTHS.findLast((name) => notePitch(name) === pitch) ?? 'C';

// Where a bass note stands in its chord, counted in letters: the third of D is an F of some kind.
const BASS_LETTERS: Record<number, number> = { 2: 1, 3: 2, 4: 2, 5: 3, 7: 4, 9: 5, 10: 6, 11: 6 };

/**
 * The bass of a slash chord, named from the chord it belongs to: `D/F#`, `A/C#`, `Gm/Bb`, never
 * `D/Gb`. Where that gives a name nobody reads (`E#`, `F##`) the plain one is used.
 */
function bassName(root: string, pitch: number, spelling: Spelling): string {
  const fallback = spelling.names[pitch] ?? 'C';
  if (pitch === notePitch(root)) return root;
  const letters = BASS_LETTERS[mod12(pitch - notePitch(root))];
  if (letters === undefined || fallback.length === 1) return fallback;
  const letter = LETTERS[(LETTERS.indexOf(root.charAt(0)) + letters) % 7] ?? 'C';
  return [`${letter}#`, `${letter}b`].find((name) => notePitch(name) === pitch) ?? fallback;
}

const TYPESET = /[♯♭]/;

/**
 * `Am7` → `Bm7`, `G/B` → `A/C#`. The quality and extensions (`m7b5`, `sus4`) are kept. With
 * `typeset` the notes are written with ♯ and ♭, as the chord itself does unless told otherwise.
 */
export function transposeChord(
  chord: string,
  semitones: number,
  spelling: Spelling = { names: EVERYDAY, diminished: EVERYDAY },
  typeset = TYPESET.test(chord),
): string {
  const parts = chordParts(chord);
  if (!parts) return chord;
  const sign = (note: string) => (typeset ? note.replace('#', '♯').replace(/b$/, '♭') : note);
  const names = isDiminished(parts.middle) ? spelling.diminished : spelling.names;
  const root = names[mod12(notePitch(parts.root) + semitones)] ?? parts.root;
  if (!parts.bass) return sign(root) + parts.middle;
  const star = /\*+$/.exec(parts.middle)?.[0] ?? '';
  const middle = parts.middle.slice(0, parts.middle.length - star.length);
  const bass = bassName(root, mod12(notePitch(parts.bass) + semitones), spelling);
  return `${sign(root)}${middle}/${sign(bass)}${star}`;
}

/**
 * A chord line, moved. Chords written above words must stay above them, so when a chord gets
 * longer or shorter (`C` → `C#`) the spaces after it give or take the difference, as far as
 * there are spaces to take: two chords never run together.
 */
export function transposeChordLine(
  line: string,
  semitones: number,
  spelling?: Spelling,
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
 * The sheet moved by `semitones`, its chords written as usual in `into`, the key they land in.
 * Without a key to go by, that is the one the chords fit best.
 */
export function transposeSheet(
  lines: SheetLine[],
  semitones: number,
  into: string | null,
): SheetLine[] {
  if (mod12(semitones) === 0) return lines;
  let key = into;
  if (!readKey(key)) {
    const guess = guessKey(lines);
    key = guess && keyName({ ...guess, pitch: mod12(guess.pitch + semitones) });
  }
  const spelling = spellingForKey(key ?? '');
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

export interface SheetView {
  lines: SheetLine[];
  /** The key to show above the sheet. */
  key: string | null;
}

/**
 * A sheet as the play view shows it: moved by the member's own `shift` and, when `sounding` is
 * asked for, up by the capo as well (BR-18.16). A capo by itself changes nothing: with no shift
 * the sheet and its key are as typed.
 */
export function viewSheet(
  lines: SheetLine[],
  noted: { key: string | null; capo: number | null },
  shift: number,
  sounding: boolean,
): SheetView {
  const { key } = noted;
  const capo = noted.capo ?? 0;
  const moved = shift + (sounding ? capo : 0);
  // The noted key already counts the capo when it is the key the song sounds in.
  const counted = isSoundingKey(lines, key, capo) ? capo : 0;
  return {
    lines: transposeSheet(lines, moved, key && transposeKey(key, moved - counted)),
    key: key && transposeKey(key, counted > 0 ? shift : moved),
  };
}
