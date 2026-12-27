import { describe, expect, it } from 'vitest';
import { parseSheet } from './sheet';
import { guessKey, isSoundingKey, readKey } from './sheet-key';

describe('readKey', () => {
  it('reads the keys of the picker and nothing else', () => {
    expect(readKey('F#m')).toEqual({ pitch: 6, minor: true });
    expect(readKey('Bb')).toEqual({ pitch: 10, minor: false });
    expect([readKey('D dorian'), readKey(''), readKey(null)]).toEqual([null, null, null]);
  });
});

describe('isSoundingKey (BR-18.16)', () => {
  it.each([
    ['F#m', 2, 'Em C G D B7 Am', true],
    ['Em', 2, 'Em C G D B7 Am', false],
    ['A', 2, 'G Em C D G', true],
    ['G', 2, 'G Em C D G', false],
    ['C', 5, 'G Em C D G', true],
    ['G', 5, 'G Em C D G', false],
    ['G', 7, 'G Em C D G', false],
    ['A', 2, 'G7 C7 D7 G7', true],
    ['F#m', 2, 'E5 G5 A5 E5', true],
    ['Bbm', 1, 'Am F E Am', true],
    ['Bm', 2, 'A- F C G A-', true],
    // Loops that do not end at home, with a capo that leads to a neighbouring key.
    ['G', 5, 'Em C G D Em C G D', false],
    ['C', 5, 'Am F C G Am F C G', false],
    ['D', 7, 'Em C G D Em C G D', true],
    // Fits both: the key of the song.
    ['C', 5, 'G C G C', true],
  ])('key %s, capo %i, chords %s: %s', (key, capo, chords, expected) => {
    expect(isSoundingKey(parseSheet(chords), key, capo)).toBe(expected);
  });

  it('says no without a capo, a key it can read, or chords', () => {
    const lines = parseSheet('Em C G D');
    expect(isSoundingKey(lines, 'F#m', null)).toBe(false);
    expect(isSoundingKey(lines, null, 2)).toBe(false);
    expect(isSoundingKey(lines, 'F# blues', 2)).toBe(false);
    expect(isSoundingKey(parseSheet('only words here'), 'F#m', 2)).toBe(false);
  });

  it('reads chords inside words as well (ChordPro)', () => {
    expect(isSoundingKey(parseSheet('[Em]Hello [C]my [G]old [D]friend'), 'F#m', 2)).toBe(true);
  });
});

describe('guessKey', () => {
  it.each([
    ['G C D G', 7, false],
    ['Am F C G', 9, true],
    ['Am Dm E7 Am', 9, true],
    ['Eb Ab Bb', 3, false],
    ['F#m7b5 B7 Em', 4, true],
    ['C G/B Am F C', 0, false],
  ])('%s', (chords, pitch, minor) => {
    expect(guessKey(parseSheet(chords))).toEqual({ pitch, minor });
  });

  it('has nothing to say about a sheet without chords', () => {
    expect(guessKey(parseSheet('la la la'))).toBeNull();
  });

  it('reads the largest sheet quickly (NFR-08)', () => {
    const lines = parseSheet('Am G '.repeat(4_000));
    const started = performance.now();
    guessKey(lines);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
