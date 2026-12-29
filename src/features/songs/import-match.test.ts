import { describe, expect, it } from 'vitest';
import { SongMatcher, withinEdits } from './import-match';
import { matchDuplicates } from './service';
import { STARTER_SONGS } from './starter-songbook';

const reasonOf = (known: [string, string?], listed: [string, string?]): string | null =>
  new SongMatcher([{ title: known[0], artist: known[1] }]).find({
    title: listed[0],
    artist: listed[1],
  })[0]?.reason ?? null;

describe('look-alikes (BR-20.5)', () => {
  it.each([
    [['Perfect', 'Ed Sheeran'], ['PERFECT', 'ed  sheeran'], 'same'],
    [['Hotel California', 'Eagles'], ['Hotel California', 'The Eagles'], 'same'],
    [['Zara Sa'], ['zara sa'], 'same'],
    [['Perfect', 'Ed Sheeran'], ['Perfect (Live)', 'Ed Sheeran'], 'version'],
    [['Tum Hi Ho', 'Arijit Singh'], ['Tum Hi Ho - Aashiqui 2', 'Arijit Singh'], 'version'],
    [['Tum Hi Ho: Aashiqui 2'], ['Tum Hi Ho', 'Arijit Singh'], 'version'],
    [['Tum Hi Ho - Aashiqui 2'], ['Tum Hi Ho - Arijit Singh'], 'version'],
    [['Perfect', 'Ed Sheeran'], ['Ed Sheeran - Perfect'], 'version'],
    [['Ed Sheeran - Perfect'], ['Perfect', 'Ed Sheeran'], 'version'],
    [['Perfect', 'Ed Sheeran'], ['Perfect'], 'artist_missing'],
    [['Hello'], ['Hello', 'Adele'], 'artist_missing'],
    [['Kesariya', 'Pritam'], ['Kesariya', 'Arijit Singh'], 'other_artist'],
    [['Hello', 'Adele'], ['Hello', 'Lionel Richie'], 'other_artist'],
    [['Kesariya', 'Arijit Singh'], ['Kesaria', 'Pritam, Arijit Singh'], 'spelling'],
    [['Tum Hi Ho', 'Arijit Singh'], ['Tumhi Ho', 'Arijit Singh'], 'spelling'],
    [['Wonderwall'], ['Wonderwal', 'Oasis'], 'spelling'],
    [['केसरिया'], ['केसरिया'], 'same'],
    [['!!!'], ['!!!'], 'same'],
  ] as [[string, string?], [string, string?], string][])('%j and %j: %s', (a, b, reason) => {
    expect(reasonOf(a, b)).toBe(reason);
  });

  it.each([
    [['Part 1'], ['Part 2']],
    [['Song number 1'], ['Song number 2']],
    [
      ['Hello', 'Adele'],
      ['Hallo', 'Kraftklub'],
    ],
    [['Run'], ['Rum']],
    [['Tum Ho'], ['Tum Hi Ho']],
    [
      ['Yesterday', 'The Beatles'],
      ['Today', 'The Beatles'],
    ],
    [['!!!'], ['???']],
    [['Medley - Adele'], ['Best of - Adele']],
  ] as [[string, string?], [string, string?]][])('%j and %j are two songs', (a, b) => {
    expect(reasonOf(a, b)).toBeNull();
  });

  it('puts the surest first and otherwise keeps the order', () => {
    const matcher = new SongMatcher([
      { title: 'Hello', artist: 'Adele' },
      { title: 'Hello', artist: 'Oasis' },
      { title: 'Hello', artist: 'Lionel Richie' },
    ]);
    expect(
      matcher.find({ title: 'Hello', artist: 'Lionel Richie' }).map((m) => m.song.artist),
    ).toEqual(['Lionel Richie', 'Adele', 'Oasis']);
  });

  it('finds everything the rule for a single song finds (BR-03.1)', () => {
    const rows = STARTER_SONGS.map((song, index) => ({
      id: String(index),
      title: song.title,
      artist: song.artist ?? null,
      archivedAt: null,
    }));
    const matcher = new SongMatcher(rows);
    for (const { title, artist } of STARTER_SONGS) {
      for (const input of [
        { title, artist },
        { title: `${title} (Live)`, artist: undefined },
        { title: title.toUpperCase(), artist: 'Somebody Else' },
      ]) {
        const found = new Set(matcher.find(input).map((m) => m.song.id));
        for (const match of matchDuplicates(rows, input)) expect(found.has(match.id)).toBe(true);
      }
    }
  });

  it('compares a full list with a full Songbook quickly', () => {
    const title = (n: number) =>
      `Some fairly long song title ${String.fromCharCode(97 + (n % 26))} ${n}`;
    const matcher = new SongMatcher(
      Array.from({ length: 2000 }, (_, n) => ({ title: title(n), artist: 'A' })),
    );
    const started = performance.now();
    for (let n = 0; n < 500; n += 1) matcher.find({ title: title(n + 5000), artist: 'A' });
    // A fraction of a second; the limit leaves room for a busy machine and coverage counting. The
    // first version of the spelling comparison took 25 times as long.
    expect(performance.now() - started).toBeLessThan(10_000);
  });
});

describe('withinEdits', () => {
  it('counts added, dropped and replaced letters up to the limit', () => {
    expect(withinEdits('abc', 'abc', 0)).toBe(true);
    expect(withinEdits('abcde', 'abde', 1)).toBe(true);
    expect(withinEdits('abcde', 'abxde', 1)).toBe(true);
    expect(withinEdits('abcde', 'xbcdy', 1)).toBe(false);
    expect(withinEdits('abcde', 'xbcdy', 2)).toBe(true);
    expect(withinEdits('abc', 'abcdef', 2)).toBe(false);
    expect(withinEdits('', 'ab', 2)).toBe(true);
  });

  it('agrees with the textbook distance on every pair of short words', () => {
    const distance = (a: string, b: string): number =>
      !a || !b
        ? a.length + b.length
        : Math.min(
            distance(a.slice(1), b.slice(1)) + (a[0] === b[0] ? 0 : 1),
            distance(a.slice(1), b) + 1,
            distance(a, b.slice(1)) + 1,
          );
    const words = [''];
    for (let n = 0; n < 31; n += 1) words.push(`${words[n]}a`, `${words[n]}b`);
    for (const a of words) {
      for (const b of words) {
        for (const max of [0, 1, 2]) expect(withinEdits(a, b, max)).toBe(distance(a, b) <= max);
      }
    }
  });
});
