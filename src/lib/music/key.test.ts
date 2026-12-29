import { describe, expect, it } from 'vitest';
import { COMMON_KEYS, formatKey, isValidKey, readKey } from './key';

describe('isValidKey', () => {
  it.each(['G', 'F#m', 'Bb', 'Em', 'A', 'C#', 'Dbm'])('accepts %s', (k) => {
    expect(isValidKey(k)).toBe(true);
  });
  it.each(['', 'H', 'g', 'G#b', 'Gmaj', 'Am7', 'a', 'E♭', ' G'])('rejects %j', (k) => {
    expect(isValidKey(k)).toBe(false);
  });
});

describe('formatKey', () => {
  it('spells out major and minor without converting enharmonics', () => {
    expect(formatKey('G')).toBe('G Major');
    expect(formatKey('F#m')).toBe('F# Minor');
    expect(formatKey('Bb')).toBe('Bb Major');
    expect(formatKey('Gb')).toBe('Gb Major');
  });
  it('returns unrecognised text unchanged', () => {
    expect(formatKey('nonsense')).toBe('nonsense');
  });
});

describe('COMMON_KEYS', () => {
  it('has 24 distinct valid keys', () => {
    expect(COMMON_KEYS).toHaveLength(24);
    expect(new Set(COMMON_KEYS).size).toBe(24);
    expect(COMMON_KEYS.every(isValidKey)).toBe(true);
  });
});

describe('readKey (FR-20): keys as people write them in a list', () => {
  it.each([
    ['g', 'G'],
    ['Am', 'Am'],
    ['am', 'Am'],
    ['AM', 'A'],
    ['F# minor', 'F#m'],
    ['f#min', 'F#m'],
    ['B♭ Major', 'Bb'],
    ['bb', 'Bb'],
    ['b', 'B'],
    ['C sharp minor', 'C#m'],
    ['E FLAT', 'Eb'],
    ['D MINOR', 'Dm'],
    ['Gmaj', 'G'],
    [' C ', 'C'],
  ])('%s → %s', (text, key) => {
    expect(readKey(text)).toBe(key);
    expect(isValidKey(readKey(text))).toBe(true);
  });

  it('leaves alone what is not a key, for the validation to refuse', () => {
    for (const text of ['H', 'capo 2', 'G7', 'Am/G', '']) expect(readKey(text)).toBe(text);
  });
});
