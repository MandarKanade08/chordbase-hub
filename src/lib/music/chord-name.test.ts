import { describe, expect, it } from 'vitest';
import {
  chordNoteNames,
  chordParts,
  isChordToken,
  isSameChord,
  notePitch,
  plainChord,
  readChord,
  splitChordLine,
} from './chord-name';

/** The chord's notes as places above the root, lowest first: `Cm7` → "1 b3 5 b7". */
const degrees = (name: string) =>
  readChord(name)
    ?.tones.sort((a, b) => a.interval - b.interval)
    .map((tone) => tone.degree)
    .join(' ');

describe('isChordToken: the longer spellings (BR-18.15)', () => {
  it.each([
    ...['C6/9', 'Cm6/9', 'C7(b9)', 'C7(#9)', 'C7(#9,b13)', 'Cm(maj7)', 'CmM7', 'Cm/maj7'],
    ...['C(add9)', 'Cm(add9)', 'Cm7(11)', 'CMaj7', 'CMAJ7', 'Cø', 'Cø7', 'CΔ', 'C∆7', 'C7alt'],
    ...[
      'Calt',
      'Cdom7',
      'C°7',
      'Cº',
      'B♭',
      'F♯m',
      'E♭maj7/B♭',
      'G*',
      'Am7**',
      'C7(b9)/G',
      'C6/9/E',
    ],
  ])('%s is a chord', (token) => {
    expect(isChordToken(token)).toBe(true);
  });

  it.each([
    ...['C(', 'C()', 'C(hold)', 'C(x2)', 'C(2)', '(C)', 'Cdom', 'G****', '*', '♭', 'B♭ass'],
    ...['Coda', 'Go', 'Do', 'Bad', 'Dim', 'Dominant', 'Gently', 'E|', 'A.', 'C7(b9', 'Am/x'],
    ...['E--0--2--3--', 'B-----0-----0---2---3---', 'E--'],
  ])('%j is not', (token) => {
    expect(isChordToken(token)).toBe(false);
  });

  it('refuses a name longer than any chord, quickly', () => {
    const started = performance.now();
    expect(isChordToken(`C${'sus4'.repeat(5000)}`)).toBe(false);
    expect(isChordToken(`C(${'b9'.repeat(5000)}`)).toBe(false);
    expect(performance.now() - started).toBeLessThan(100);
  });
});

describe('splitChordLine', () => {
  const chords = (line: string) =>
    splitChordLine(line)
      .filter((piece) => piece.kind === 'chord')
      .map((piece) => piece.text);

  it('finds the chords and keeps what stands around them apart', () => {
    expect(splitChordLine(' (Am)  C7(b9), G/B')).toEqual([
      { text: ' ', kind: 'gap' },
      { text: '(', kind: 'mark' },
      { text: 'Am', kind: 'chord' },
      { text: ')', kind: 'mark' },
      { text: '  ', kind: 'gap' },
      { text: 'C7(b9)', kind: 'chord' },
      { text: ',', kind: 'mark' },
      { text: ' ', kind: 'gap' },
      { text: 'G/B', kind: 'chord' },
    ]);
  });

  it('tells brackets around a chord from its own', () => {
    expect(chords('(C7(b9)) ((D)) (E G) [Am]')).toEqual(['C7(b9)', 'D', 'E', 'G', 'Am']);
    expect(chords('(C,G) C7(#9,b13) (Am,Dm)')).toEqual(['C', 'G', 'C7(#9,b13)', 'Am', 'Dm']);
  });

  it.each([
    '',
    '   ',
    'Am G',
    '((',
    '))',
    ',,',
    'C7(b9',
    '| Am\u00a0| G |',
    'words, and (more) words',
  ])('joined together the pieces are the line again: %j', (line) => {
    expect(
      splitChordLine(line)
        .map((piece) => piece.text)
        .join(''),
    ).toBe(line);
  });

  it('takes time in proportion to the line on hostile input (NFR-08)', () => {
    const started = performance.now();
    for (const unit of ['(', ')', ',', '(,', 'C(', ' ', '[(', '(,b9']) {
      splitChordLine(unit.repeat(Math.floor(20_000 / unit.length)));
    }
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe('plainChord, chordParts, isSameChord', () => {
  it('writes a chord in plain letters', () => {
    expect(plainChord('B♭m7*')).toBe('Bbm7');
    expect(plainChord('F♯/A♯')).toBe('F#/A#');
  });

  it('takes a chord apart, a 6/9 being no bass note', () => {
    expect(chordParts('C#m7/G#')).toEqual({ root: 'C#', middle: 'm7', bass: 'G#' });
    expect(chordParts('C6/9')).toEqual({ root: 'C', middle: '6/9', bass: null });
    expect(chordParts('Cm/maj7')).toEqual({ root: 'C', middle: 'm/maj7', bass: null });
    expect(chordParts('B♭')).toEqual({ root: 'B♭', middle: '', bass: null });
    expect(chordParts('Hello')).toBeNull();
  });

  it('knows one chord by two names', () => {
    expect(isSameChord('A#m7', 'Bbm7')).toBe(true);
    expect(isSameChord('C/G#', 'C/Ab')).toBe(true);
    expect(isSameChord('C', 'Cm')).toBe(false);
    expect(isSameChord('C', 'C/G')).toBe(false);
    expect(isSameChord('x2', 'x2')).toBe(true);
    expect(isSameChord('x2', 'C')).toBe(false);
  });

  it('gives a note one pitch under both names', () => {
    expect([notePitch('Bb'), notePitch('A#'), notePitch('B♭'), notePitch('Cb')]).toEqual([
      10, 10, 10, 11,
    ]);
  });
});

describe('readChord: the notes of a chord', () => {
  it.each([
    ['C', '1 3 5'],
    ['Cmaj', '1 3 5'],
    ['Cm', '1 b3 5'],
    ['C-', '1 b3 5'],
    ['C5', '1 5'],
    ['C6', '1 3 5 6'],
    ['Cm6', '1 b3 5 6'],
    ['C6/9', '1 9 3 5 6'],
    ['C7', '1 3 5 b7'],
    ['Cdom7', '1 3 5 b7'],
    ['Cm7', '1 b3 5 b7'],
    ['C-7', '1 b3 5 b7'],
    ['Cmaj7', '1 3 5 7'],
    ['CM7', '1 3 5 7'],
    ['CMaj7', '1 3 5 7'],
    ['CΔ', '1 3 5 7'],
    ['CΔ7', '1 3 5 7'],
    ['Cm(maj7)', '1 b3 5 7'],
    ['CmM7', '1 b3 5 7'],
    ['Cmmaj7', '1 b3 5 7'],
    ['Cm/maj7', '1 b3 5 7'],
    ['C9', '1 9 3 5 b7'],
    ['Cmaj9', '1 9 3 5 7'],
    ['Cm9', '1 9 b3 5 b7'],
    ['C11', '1 9 11 5 b7'],
    ['Cm11', '1 9 b3 11 5 b7'],
    ['C13', '1 9 3 5 13 b7'],
    ['Cdim', '1 b3 b5'],
    ['Cdim7', '1 b3 b5 bb7'],
    ['C°7', '1 b3 b5 bb7'],
    ['Cm7b5', '1 b3 b5 b7'],
    ['Cm7(b5)', '1 b3 b5 b7'],
    ['Cm7-5', '1 b3 b5 b7'],
    ['Cø', '1 b3 b5 b7'],
    ['Cø7', '1 b3 b5 b7'],
    ['Caug', '1 3 #5'],
    ['C+', '1 3 #5'],
    ['C+5', '1 3 #5'],
    ['C+7', '1 3 #5 b7'],
    ['C7+', '1 3 #5 b7'],
    ['C7#5', '1 3 #5 b7'],
    ['C-5', '1 3 b5'],
    ['C(b5)', '1 3 b5'],
    ['Csus2', '1 9 5'],
    ['Csus', '1 4 5'],
    ['Csus4', '1 4 5'],
    ['Csus2sus4', '1 9 4 5'],
    ['C7sus4', '1 4 5 b7'],
    ['C9sus4', '1 9 4 5 b7'],
    ['C2', '1 9 5'],
    ['C4', '1 4 5'],
    ['Cadd9', '1 9 3 5'],
    ['C(add9)', '1 9 3 5'],
    ['Cadd2', '1 9 3 5'],
    ['Cmadd9', '1 9 b3 5'],
    ['Cadd#11', '1 3 #11 5'],
    ['Cm7(11)', '1 b3 11 5 b7'],
    ['C7(13)', '1 3 5 13 b7'],
    ['C7b9', '1 b9 3 5 b7'],
    ['C7(b9)', '1 b9 3 5 b7'],
    ['C7#9', '1 #9 3 5 b7'],
    ['C7b5', '1 3 b5 b7'],
    ['C9#11', '1 9 3 #11 5 b7'],
    ['C13b9', '1 b9 3 5 13 b7'],
    ['C7(#9,b13)', '1 #9 3 5 b13 b7'],
    ['Cmaj7#11', '1 3 #11 5 7'],
    ['C7alt', '1 #9 3 #5 b7'],
    ['Calt', '1 #9 3 #5 b7'],
    ['C7no3', '1 5 b7'],
    ['Cno5', '1 3'],
  ])('%s is %s', (name, notes) => {
    expect(degrees(name)).toBe(notes);
  });

  it('puts the bass of a slash chord lowest', () => {
    expect(readChord('D/F#')).toMatchObject({ root: 2, bass: 6 });
    expect(readChord('Am7')).toMatchObject({ root: 9, bass: 9 });
  });

  it('says so when it does not know, rather than guessing', () => {
    expect(readChord('Hello')).toBeNull();
    expect(readChord('Csus9')).toBeNull();
    expect(readChord('C77')).toBeNull();
  });
});

describe('chordNoteNames', () => {
  it.each([
    ['C', 'C E G'],
    ['Cm7', 'C Eb G Bb'],
    ['F#', 'F# A# C#'],
    ['Gb', 'Gb Bb Db'],
    ['D/F#', 'D F# A'],
    ['C/D', 'D C E G'],
    ['E7#9', 'E G# B D G'],
    ['Cdim7', 'C Eb Gb A'],
    ['B♭6/9', 'Bb D F G C'],
    ['nothing', ''],
  ])('%s: %s', (name, notes) => {
    expect(chordNoteNames(name).join(' ')).toBe(notes);
  });
});
