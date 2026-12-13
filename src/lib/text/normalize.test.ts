import { describe, expect, it } from 'vitest';
import { escapeLike, normalizeForMatch, normalizeStored } from './normalize';

// Executable specification of spec 04 "Normalisation".
describe('normalizeStored (search form: qualifiers kept)', () => {
  const table: [string, string][] = [
    ['Perfect', 'perfect'],
    ['  PERFECT  ', 'perfect'],
    ['Beyoncé', 'beyonce'],
    ['Sigur Rós', 'sigur ros'],
    ['Mötley Crüe', 'motley crue'],
    ['Simon & Garfunkel', 'simon and garfunkel'],
    ['Simon&Garfunkel', 'simon and garfunkel'],
    ['The Beatles', 'beatles'],
    ['Theory of a Deadman', 'theory of a deadman'],
    ["Don't Stop Believin'", 'dont stop believin'],
    ['Don’t Stop', 'dont stop'],
    ['Hotel California (Live)', 'hotel california live'],
    ['Wish You Were Here - 2011 Remaster', 'wish you were here 2011 remaster'],
    ['AC/DC', 'ac dc'],
    ['Hello,   World!!', 'hello world'],
    ['Zero​Width', 'zerowidth'],
    ['', ''],
  ];
  it.each(table)('%j → %j', (input, expected) => {
    expect(normalizeStored(input)).toBe(expected);
  });

  it('keeps Devanagari letters and their vowel signs', () => {
    const title = 'तुम ही हो';
    expect(normalizeStored(title)).toBe(title);
    expect(normalizeStored('कहानी')).toBe('कहानी');
    expect(normalizeStored('कहानी')).not.toBe(normalizeStored('कहनी'));
  });
});

describe('normalizeForMatch (duplicate form: qualifiers removed)', () => {
  const table: [string, string][] = [
    ['Perfect (Live)', 'perfect'],
    ['Perfect [Acoustic]', 'perfect'],
    ['Perfect - Live', 'perfect'],
    ['Perfect - Acoustic Version', 'perfect'],
    ['Wish You Were Here - 2011 Remaster', 'wish you were here'],
    ['Under Pressure feat. David Bowie', 'under pressure'],
    ['Under Pressure ft. David Bowie', 'under pressure'],
    ['Under Pressure (Remastered 2011)', 'under pressure'],
    ['Ed Sheeran', 'ed sheeran'],
    ['The Rolling Stones', 'rolling stones'],
    ['Song - Part 2', 'song part 2'],
  ];
  it.each(table)('%j → %j', (input, expected) => {
    expect(normalizeForMatch(input)).toBe(expected);
  });

  it('treats casing and punctuation variants of a title as equal', () => {
    expect(normalizeForMatch('perfect')).toBe(normalizeForMatch('Perfect (Live)'));
    expect(normalizeForMatch('Ed  Sheeran')).toBe(normalizeForMatch('ed sheeran'));
  });
});

describe('escapeLike', () => {
  it('escapes wildcard characters so user text matches literally', () => {
    expect(escapeLike('100%_sure\\')).toBe('100\\%\\_sure\\\\');
    expect(escapeLike('plain')).toBe('plain');
  });
});
