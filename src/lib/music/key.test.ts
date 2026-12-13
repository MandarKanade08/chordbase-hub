import { describe, expect, it } from 'vitest';
import { COMMON_KEYS, formatKey, isValidKey } from './key';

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
