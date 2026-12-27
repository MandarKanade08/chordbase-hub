// The key of the chords in a sheet (FR-18, BR-18.10, BR-18.16). A member notes a key above the
// sheet, or none, and with a capo that key can be either of two: the one the song sounds in, or
// the one the typed chords are in. The chords themselves tell which. Pure functions.

import { chordParts, mod12, notePitch, plainChord, splitChordLine } from './chord-name';
import { isValidKey } from './key';
import { chordsAsTyped, type SheetLine } from './sheet';

type Quality = 'major' | 'minor' | 'dim';

interface Heard {
  root: number;
  /** `open`: neither major nor minor, like `A5` and `Asus4`. */
  quality: Quality | 'open';
}

export interface Tonic {
  pitch: number;
  minor: boolean;
}

/** `F#m` → 6, minor. `null` for a key in free text (`D dorian`). */
export function readKey(key: string | null): Tonic | null {
  if (!key || !isValidKey(key)) return null;
  const minor = key.endsWith('m');
  return { pitch: notePitch(minor ? key.slice(0, -1) : key), minor };
}

/** A diminished or half-diminished chord, by what follows its root: `dim7`, `°`, `ø`, `m7b5`. */
export const isDiminished = (middle: string) => /^(?:dim|[°ºøØ]|m(?:in)?7\(?[b♭]5)/.test(middle);

/** Every chord of the sheet in the order played, repeats included. */
function heardIn(lines: readonly SheetLine[]): Heard[] {
  const heard: Heard[] = [];
  for (const text of chordsAsTyped(lines)) {
    for (const piece of splitChordLine(text)) {
      const parts = piece.kind === 'chord' ? chordParts(plainChord(piece.text)) : null;
      if (!parts) continue;
      const quality = isDiminished(parts.middle)
        ? 'dim'
        : /^(?:m(?!aj)|-(?!5|9|11|13))/.test(parts.middle)
          ? 'minor'
          : /^(?:5|sus)/.test(parts.middle)
            ? 'open'
            : 'major';
      heard.push({ root: notePitch(parts.root), quality });
    }
  }
  return heard;
}

// The chords that belong to a key, by semitones above its first note. A major chord on the flat
// seventh, and in a minor key the major chord on the fifth, are as usual as the rest.
const MAJOR_KEY: Record<number, Quality> = {
  0: 'major',
  2: 'minor',
  4: 'minor',
  5: 'major',
  7: 'major',
  9: 'minor',
  10: 'major',
  11: 'dim',
};
const MINOR_KEY: Record<number, Quality> = {
  0: 'minor',
  2: 'dim',
  3: 'major',
  5: 'minor',
  7: 'minor',
  8: 'major',
  10: 'major',
};

/** What a first or last chord on the key's own chord adds: enough to settle a tie, no more. */
const HOME = 0.1;

/** How well the chords fit a key: the share that belongs to it, and more if it starts or ends there. */
function fit(heard: readonly Heard[], { pitch, minor }: Tonic): number {
  if (heard.length === 0) return 0;
  const is = (quality: Heard['quality'], usual: Quality | undefined) =>
    usual !== undefined && (quality === usual || (quality === 'open' && usual !== 'dim'));
  const home = (chord: Heard | undefined) =>
    chord?.root === pitch && is(chord.quality, minor ? 'minor' : 'major') ? HOME : 0;
  let points = 0;
  for (const { root, quality } of heard) {
    const step = mod12(root - pitch);
    if (is(quality, (minor ? MINOR_KEY : MAJOR_KEY)[step]))
      points += !minor && step === 10 ? 0.5 : 1;
    else if (minor && step === 7 && quality === 'major') points += 1;
  }
  return points / heard.length + home(heard[0]) + home(heard.at(-1));
}

/**
 * Whether the key noted above a sheet with a capo is the one the song sounds in (`F#m`, capo 2,
 * chords typed as `Em …`) and not the one the chords are typed in. When the chords fit both
 * equally well it is taken as the sounding key: a new sheet starts with the song's key.
 */
export function isSoundingKey(
  lines: readonly SheetLine[],
  key: string | null,
  capo: number | null,
): boolean {
  const noted = readKey(key);
  if (!noted || !capo) return false;
  const heard = heardIn(lines);
  if (heard.length === 0) return false;
  return fit(heard, { ...noted, pitch: mod12(noted.pitch - capo) }) >= fit(heard, noted);
}

/** The key the typed chords fit best, for a sheet without a noted key; `null` without chords. */
export function guessKey(lines: readonly SheetLine[]): Tonic | null {
  const heard = heardIn(lines);
  if (heard.length === 0) return null;
  let best: Tonic = { pitch: 0, minor: false };
  let most = -1;
  for (const minor of [false, true]) {
    for (let pitch = 0; pitch < 12; pitch += 1) {
      const points = fit(heard, { pitch, minor });
      if (points > most) {
        most = points;
        best = { pitch, minor };
      }
    }
  }
  return best;
}
