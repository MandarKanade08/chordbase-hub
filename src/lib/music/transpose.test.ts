import { describe, expect, it } from 'vitest';
import { parseSheet, type SheetLine } from './sheet';
import { notePitch } from './chord-name';
import { COMMON_KEYS, formatKey } from './key';
import {
  spellingForKey,
  transposeChord,
  transposeChordLine,
  transposeKey,
  transposeSheet,
  viewSheet,
} from './transpose';

const TWELVE = Array.from({ length: 12 }, (_, pitch) => pitch);
const sharp = spellingForKey('E');
const flat = spellingForKey('Ab');

describe('transposeKey', () => {
  it('moves major and minor keys and spells them as the key picker does', () => {
    expect(transposeKey('G', 2)).toBe('A');
    expect(transposeKey('Em', 3)).toBe('Gm');
    expect(transposeKey('A', 1)).toBe('Bb');
    expect(transposeKey('C', -1)).toBe('B');
    expect(transposeKey('Bb', 12)).toBe('Bb');
  });

  it('names the key eight up from C minor as musicians do', () => {
    expect(transposeKey('F#m', 2)).toBe('G#m');
    expect(formatKey('G#m')).toBe('G# Minor');
    expect(transposeKey('G', 1)).toBe('Ab');
  });

  it('leaves free-text keys alone', () => {
    expect(transposeKey('D dorian', 2)).toBe('D dorian');
  });
});

describe('spellingForKey', () => {
  // The notes with two names: C#/Db, D#/Eb, F#/Gb, G#/Ab, A#/Bb.
  const signs = (names: readonly string[]) =>
    [1, 3, 6, 8, 10].map((pitch) => names[pitch]).join(' ');

  it.each([
    ['C', 'C# Eb F# Ab Bb'],
    ['G', 'C# Eb F# G# Bb'],
    ['E', 'C# D# F# G# A#'],
    ['F', 'Db Eb F# Ab Bb'],
    ['Bb', 'Db Eb Gb Ab Bb'],
    ['Ab', 'Db Eb Gb Ab Bb'],
    ['F#m', 'C# D# F# G# A#'],
    ['Am', 'C# Eb F# G# Bb'],
    ['Dm', 'C# Eb F# Ab Bb'],
    ['Gm', 'Db Eb F# Ab Bb'],
    ['D dorian', 'C# Eb F# Ab Bb'],
    ['E#', 'C# Eb F# Ab Bb'],
  ])('in %s: %s', (key, expected) => {
    expect(signs(spellingForKey(key).names)).toBe(expected);
  });

  it('leads up into the next chord with a diminished one from outside the key', () => {
    expect(spellingForKey('C').diminished[8]).toBe('G#');
    expect(spellingForKey('Cm').diminished[6]).toBe('F#');
    // Inside the key it has the name of the key.
    expect(spellingForKey('Bbm').diminished[0]).toBe('C');
    expect(spellingForKey('Fm').diminished[10]).toBe('Bb');
  });

  it('always names every note by its own pitch', () => {
    for (const key of [...COMMON_KEYS, 'Gb', 'Db', 'D#m', 'G#m', 'A#m', 'Cb', 'E#']) {
      const { names, diminished } = spellingForKey(key);
      for (const list of [names, diminished]) expect(list.map(notePitch)).toEqual(TWELVE);
    }
  });
});

describe('transposeChord', () => {
  it('moves the root and the bass and keeps the rest', () => {
    expect(transposeChord('Am7', 2, sharp)).toBe('Bm7');
    expect(transposeChord('G/B', 2, sharp)).toBe('A/C#');
    expect(transposeChord('C#m7b5', 1, sharp)).toBe('Dm7b5');
    expect(transposeChord('E7#9', -2, sharp)).toBe('D7#9');
    expect(transposeChord('Fmaj7', 3, flat)).toBe('Abmaj7');
    expect(transposeChord('Bsus4', 1)).toBe('Csus4');
  });

  it('names a chord for the key, or by its everyday name when there is no key', () => {
    expect(transposeChord('A', 1, flat)).toBe('Bb');
    expect(transposeChord('A', 1, sharp)).toBe('A#');
    expect(transposeChord('Eb', 3)).toBe('F#');
    expect(transposeChord('F#', 2)).toBe('Ab');
  });

  it.each([
    ['B/D#', 3, 'Gm', 'D/F#'],
    ['B/D#', -2, 'Dm', 'A/C#'],
    ['B/D#', 5, 'Am', 'E/G#'],
    ['A/C#', 1, 'Eb', 'Bb/D'],
    ['Em/G', 3, 'Gm', 'Gm/Bb'],
    ['D/C', 1, 'Ab', 'Eb/Db'],
    ['Am/F#', 3, 'Eb', 'Cm/A'],
    ['G/A', -1, 'F#', 'F#/G#'],
    ['D/F#', -1, 'C#', 'C#/F'],
    ['D/D', 1, 'Eb', 'Eb/Eb'],
    ['C/F#', 2, 'D', 'D/G#'],
  ])('names the bass from its chord: %s by %i in %s is %s', (chord, by, key, expected) => {
    expect(transposeChord(chord, by, spellingForKey(key))).toBe(expected);
  });

  it('leaves anything that is not a chord as it is', () => {
    expect(transposeChord('x2', 2, sharp)).toBe('x2');
    expect(transposeChord('|', 2, sharp)).toBe('|');
    expect(transposeChord('N.C.', 2, sharp)).toBe('N.C.');
  });
});

describe('transposeChordLine', () => {
  it('keeps every chord in its column when a name gets longer or shorter', () => {
    //                          0    5    10
    expect(transposeChordLine('C    F    G', 1, sharp)).toBe('C#   F#   G#');
    expect(transposeChordLine('C#   F#   G#', -1, sharp)).toBe('C    F    G');
    expect(transposeChordLine('  Am      G/B', 2, sharp)).toBe('  Bm      A/C#');
  });

  it('never runs two chords together when there is no space to give', () => {
    expect(transposeChordLine('C F G', 1, sharp)).toBe('C# F# G#');
  });

  it('moves chords between bars, brackets and commas and leaves the marks', () => {
    expect(transposeChordLine('| Am | G  | x2', 2, sharp)).toBe('| Bm | A  | x2');
    expect(transposeChordLine('[Am]', 3, flat)).toBe('[Cm]');
    expect(transposeChordLine('(D), (A)', 2, sharp)).toBe('(E), (B)');
  });
});

describe('transposeSheet', () => {
  const lines = parseSheet('[Verse]\nG       Em\nwords stay Am here\nC   D');

  it('moves only the chord lines, spelled for the key the sheet lands in', () => {
    expect(transposeSheet(lines, 1, 'Ab').map((l) => ('text' in l ? l.text : ''))).toEqual([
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
    const there = transposeSheet(lines, 5, 'C');
    expect(transposeSheet(there, -5, 'G')).toEqual(lines);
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
    const moved = transposeSheet(lyrics, 2, 'D');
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
    expect(chords(transposeSheet(lyrics, 1, 'Ab'))).toEqual([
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
    expect(transposeChord(from, 2, sharp)).toBe(to);
    expect(transposeChordLine(from, 2, sharp)).toBe(to);
  });

  it('keeps ♯ and ♭ where the sheet writes them', () => {
    expect(transposeChord('B♭', -2, flat)).toBe('A♭');
    expect(transposeChord('F♯m7/C♯', 2, sharp)).toBe('G♯m7/D♯');
    expect(transposeChord('B♭m7♭5', 1, flat)).toBe('Bm7♭5');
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
    const [line] = transposeSheet(parseSheet('Ebmaj7   F6/9   G'), 2, 'A');
    expect(line).toEqual({ kind: 'chords', text: 'Fmaj7    G6/9   A' });
  });

  it('moves chords parted by a no-break space, as web pages have them', () => {
    expect(transposeChordLine('Am\u00a0G', 2, sharp)).toBe('Bm\u00a0A');
  });
});

describe('transposeSheet without a noted key', () => {
  const moved = (text: string, by: number) =>
    transposeSheet(parseSheet(text), by, null).map((line) => ('text' in line ? line.text : ''))[0];

  it('names the chords for the key they fit best', () => {
    expect(moved('Eb Ab Bb Eb', 3)).toBe('F# B  C# F#');
    expect(moved('A E F#m D A', 7)).toBe('E B C#m A E');
    expect(moved('G C D G', 1)).toBe('Ab Db Eb Ab');
    expect(moved('E5 G5 A5 E5', 3)).toBe('G5 Bb5 C5 G5');
  });
});

describe('viewSheet: a sheet with a capo (BR-18.16)', () => {
  const lines = parseSheet('Em  C  G  D  B7/D#');
  const view = (key: string | null, capo: number | null, shift: number, sounding: boolean) => {
    const seen = viewSheet(lines, { key, capo }, shift, sounding);
    const [first] = seen.lines;
    return [seen.key, first && 'text' in first ? first.text : ''];
  };

  it('shows the sheet and its key as typed, whatever the capo', () => {
    for (const key of ['F#m', 'Em', null]) {
      const seen = viewSheet(lines, { key, capo: 2 }, 0, false);
      expect(seen.lines).toBe(lines);
      expect(seen.key).toBe(key);
    }
  });

  it('counts the capo once when the noted key is the one the song sounds in', () => {
    expect(view('F#m', 2, 0, true)).toEqual(['F#m', 'F#m D  A  E  C#7/F']);
    expect(view('F#m', 2, 2, false)).toEqual(['G#m', 'F#m D  A  E  C#7/F']);
    expect(view('F#m', 2, 1, true)).toEqual(['Gm', 'Gm  Eb Bb F  D7/F#']);
  });

  it('moves the key along when it is the key of the typed chords', () => {
    expect(view('Em', 2, 0, true)).toEqual(['F#m', 'F#m D  A  E  C#7/F']);
    expect(view('Em', 2, 2, false)).toEqual(['F#m', 'F#m D  A  E  C#7/F']);
  });

  it('comes back to the typed chords when the member moves down by the capo', () => {
    expect(viewSheet(lines, { key: 'F#m', capo: 2 }, -2, true).lines).toBe(lines);
    expect(viewSheet(lines, { key: 'F#m', capo: 2 }, -2, true).key).toBe('Em');
  });

  it('keeps a free-text key, and does without key or capo', () => {
    expect(view('E dorian', 2, 0, true)).toEqual(['E dorian', 'F#m D  A  E  C#7/F']);
    expect(view(null, 2, 0, true)).toEqual([null, 'F#m D  A  E  C#7/F']);
    expect(view('Em', null, 2, true)).toEqual(['F#m', 'F#m D  A  E  C#7/F']);
  });
});
