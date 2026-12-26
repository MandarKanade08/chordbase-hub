import { describe, expect, it } from 'vitest';
import { parseSheet, type SheetLine } from './sheet';
import {
  spellingForKey,
  transposeChord,
  transposeChordLine,
  transposeKey,
  transposeSheet,
} from './transpose';

describe('transposeKey', () => {
  it('moves major and minor keys and spells them as the key picker does', () => {
    expect(transposeKey('G', 2)).toBe('A');
    expect(transposeKey('Em', 3)).toBe('Gm');
    expect(transposeKey('A', 1)).toBe('Bb');
    expect(transposeKey('C', -1)).toBe('B');
    expect(transposeKey('Bb', 12)).toBe('Bb');
  });

  it('leaves free-text keys alone', () => {
    expect(transposeKey('D dorian', 2)).toBe('D dorian');
  });
});

describe('spellingForKey', () => {
  it('uses flats in flat keys, sharps in sharp keys and the mix in C and A minor', () => {
    expect(['F', 'Bb', 'Eb', 'Ab', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm'].map(spellingForKey)).toEqual(
      Array(9).fill('flat'),
    );
    expect(['G', 'D', 'A', 'E', 'B', 'F#', 'Em', 'Bm', 'F#m', 'C#m'].map(spellingForKey)).toEqual(
      Array(10).fill('sharp'),
    );
    expect(['C', 'Am'].map(spellingForKey)).toEqual(['mixed', 'mixed']);
  });
});

describe('transposeChord', () => {
  it('moves the root and the bass and keeps the rest', () => {
    expect(transposeChord('Am7', 2, 'sharp')).toBe('Bm7');
    expect(transposeChord('G/B', 2, 'sharp')).toBe('A/C#');
    expect(transposeChord('C#m7b5', 1, 'sharp')).toBe('Dm7b5');
    expect(transposeChord('E7#9', -2, 'sharp')).toBe('D7#9');
    expect(transposeChord('Fmaj7', 3, 'flat')).toBe('Abmaj7');
    expect(transposeChord('Bsus4', 1, 'mixed')).toBe('Csus4');
  });

  it('spells for the key, or keeps the chord own accidental when there is no key', () => {
    expect(transposeChord('A', 1, 'flat')).toBe('Bb');
    expect(transposeChord('A', 1, 'sharp')).toBe('A#');
    expect(transposeChord('Eb', 2, null)).toBe('F');
    expect(transposeChord('Eb', 3, null)).toBe('Gb');
    expect(transposeChord('F#', 2, null)).toBe('G#');
    expect(transposeChord('G', 1, null)).toBe('Ab');
  });

  it('leaves anything that is not a chord as it is', () => {
    expect(transposeChord('x2', 2, 'sharp')).toBe('x2');
    expect(transposeChord('|', 2, 'sharp')).toBe('|');
    expect(transposeChord('N.C.', 2, 'sharp')).toBe('N.C.');
  });
});

describe('transposeChordLine', () => {
  it('keeps every chord in its column when a name gets longer or shorter', () => {
    //                          0    5    10
    expect(transposeChordLine('C    F    G', 1, 'sharp')).toBe('C#   F#   G#');
    expect(transposeChordLine('C#   F#   G#', -1, 'sharp')).toBe('C    F    G');
    expect(transposeChordLine('  Am      G/B', 2, 'sharp')).toBe('  Bm      A/C#');
  });

  it('never runs two chords together when there is no space to give', () => {
    expect(transposeChordLine('C F G', 1, 'sharp')).toBe('C# F# G#');
  });

  it('moves chords between bars, brackets and commas and leaves the marks', () => {
    expect(transposeChordLine('| Am | G  | x2', 2, 'sharp')).toBe('| Bm | A  | x2');
    expect(transposeChordLine('[Am]', 3, 'flat')).toBe('[Cm]');
    expect(transposeChordLine('(D), (A)', 2, 'sharp')).toBe('(E), (B)');
  });
});

describe('transposeSheet', () => {
  const lines = parseSheet('[Verse]\nG       Em\nwords stay Am here\nC   D');

  it('moves only the chord lines, spelled for the key the sheet lands in', () => {
    expect(transposeSheet(lines, 1, 'G').map((l) => ('text' in l ? l.text : ''))).toEqual([
      'Verse',
      'Ab      Fm',
      'words stay Am here',
      'Db  Eb',
    ]);
  });

  it('returns the same lines for no shift, and for a full octave', () => {
    expect(transposeSheet(lines, 0, 'G')).toBe(lines);
    expect(transposeSheet(lines, 12, 'G')).toBe(lines);
  });

  it('goes there and back to the sheet as written', () => {
    const there = transposeSheet(lines, 5, 'G');
    expect(transposeSheet(there, -5, 'C')).toEqual(lines);
  });
});

describe('transposeSheet: chords attached to words (BR-18.13)', () => {
  const lyrics: SheetLine[] = [
    {
      kind: 'lyrics',
      words: [
        [{ chord: 'Am', text: 'Hello ' }],
        [
          { chord: '', text: 'dar' },
          { chord: 'G/B', text: 'ling ' },
        ],
        [{ chord: '(C)', text: 'la ' }],
        [{ chord: 'F G', text: 'la ' }],
        [{ chord: 'N.C.', text: 'wait ' }],
        [{ chord: '|', text: '' }],
      ],
    },
    { kind: 'text', text: 'Am I the only one' },
  ];
  const chords = (lines: SheetLine[]) =>
    lines.flatMap((line) =>
      line.kind === 'lyrics' ? line.words.flat().map((part) => part.chord) : [],
    );

  it('moves every chord and leaves the words, bar marks and plain lines alone', () => {
    const moved = transposeSheet(lyrics, 2, 'C');
    expect(chords(moved)).toEqual(['Bm', '', 'A/C#', '(D)', 'G A', 'N.C.', '|']);
    const [first, second] = moved as [Extract<SheetLine, { kind: 'lyrics' }>, SheetLine];
    expect(first.words.flat().map((part) => part.text)).toEqual(
      (lyrics[0] as Extract<SheetLine, { kind: 'lyrics' }>).words.flat().map((part) => part.text),
    );
    // A chord name that merely appears in a line of words is not a chord.
    expect(second).toEqual({ kind: 'text', text: 'Am I the only one' });
  });

  it('spells for the key the sheet lands in, and does not touch what it was given', () => {
    const copy = structuredClone(lyrics);
    expect(chords(transposeSheet(lyrics, 1, 'G'))).toEqual([
      'Bbm',
      '',
      'Ab/C',
      '(Db)',
      'Gb Ab',
      'N.C.',
      '|',
    ]);
    expect(lyrics).toEqual(copy);
    expect(transposeSheet(lyrics, 0, 'C')).toBe(lyrics);
  });
});

describe('transposing the longer chord spellings (BR-18.15)', () => {
  it.each([
    ['C6/9', 'D6/9'],
    ['C7(b9)', 'D7(b9)'],
    ['Cm(maj7)/G', 'Dm(maj7)/A'],
    ['C7(#9,b13)', 'D7(#9,b13)'],
    ['Cø', 'Dø'],
    ['G/B*', 'A/C#*'],
    ['Am*', 'Bm*'],
  ])('%s two up is %s', (from, to) => {
    expect(transposeChord(from, 2, 'sharp')).toBe(to);
    expect(transposeChordLine(from, 2, 'sharp')).toBe(to);
  });

  it('keeps ♯ and ♭ where the sheet writes them', () => {
    expect(transposeChord('B♭', -2, 'flat')).toBe('A♭');
    expect(transposeChord('F♯m7/C♯', 2, null)).toBe('G♯m7/D♯');
    expect(transposeChord('B♭m7♭5', 1, 'flat')).toBe('Bm7♭5');
  });

  it('writes the whole sheet with ♯ and ♭ when one of its chords does', () => {
    const moved = transposeSheet(parseSheet('F  B♭  C\n[F]la'), 3, null);
    expect(moved[0]).toEqual({ kind: 'chords', text: 'A♭ D♭  E♭' });
    expect(moved[1]).toMatchObject({ words: [[{ chord: 'A♭' }]] });
  });

  it('leaves a guitar tab without bar lines alone', () => {
    const tab = parseSheet('E--0--2--3--\nB--1--3--0--');
    expect(tab.map((line) => line.kind)).toEqual(['text', 'text']);
    expect(transposeSheet(tab, 2, 'G')).toEqual(tab);
  });

  it('moves the line that used to stay behind', () => {
    const [line] = transposeSheet(parseSheet('Ebmaj7   F6/9   G'), 2, 'G');
    expect(line).toEqual({ kind: 'chords', text: 'Fmaj7    G6/9   A' });
  });

  it('moves chords parted by a no-break space, as web pages have them', () => {
    expect(transposeChordLine('Am\u00a0G', 2, 'sharp')).toBe('Bm\u00a0A');
  });
});
