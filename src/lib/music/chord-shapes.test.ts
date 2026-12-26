import { describe, expect, it } from 'vitest';
import { mod12, readChord } from './chord-name';
import { describeGuitarShape, guitarShapes, keyboardShape, type GuitarShape } from './chord-shapes';

const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const KINDS = [
  ...['', 'm', '5', '6', 'm6', '6/9', 'm6/9', '7', 'm7', 'maj7', 'm(maj7)', '9', 'm9', 'maj9'],
  ...['11', 'm11', '13', 'm13', 'maj13', 'dim', 'dim7', 'm7b5', 'aug', '7#5', '7b5', '7b9', '7#9'],
  ...['7b13', '7#11', 'maj7#11', '7b9#5', '7alt', 'sus2', 'sus4', '7sus4', '9sus4', 'add9'],
  ...['madd9', 'add11', 'sus2sus4'],
];
const TUNING = [4, 9, 2, 7, 11, 4];

const ALL = [
  ...ROOTS.flatMap((root) => KINDS.map((kind) => root + kind)),
  ...ROOTS.flatMap((root) =>
    ['', 'm', '7', 'm7', 'maj7'].flatMap((kind) =>
      ROOTS.filter((bass) => bass !== root).map((bass) => `${root}${kind}/${bass}`),
    ),
  ),
];

const text = (shape: GuitarShape | undefined) =>
  shape?.frets.map((fret) => fret ?? 'x').join('') ?? '';

/** What is wrong with a shape, checked from the strings up and not with the code that made it. */
function faults(name: string, shape: GuitarShape): string[] {
  const chord = readChord(name);
  if (!chord) return ['not read'];
  const found: string[] = [];
  const pitches = shape.frets.flatMap((fret, s) =>
    fret === null ? [] : [mod12((TUNING[s] ?? 0) + fret)],
  );
  const wanted = chord.tones.map((tone) => tone.pitch);
  if (pitches[0] !== chord.bass) found.push('wrong bass');
  if (pitches.slice(1).some((pitch) => !wanted.includes(pitch))) found.push('foreign note');
  for (const tone of chord.tones) {
    if (!chord.optional.has(tone.interval) && !pitches.includes(tone.pitch)) {
      found.push(`no ${tone.degree}`);
    }
  }
  const down = shape.frets.filter((fret): fret is number => fret !== null && fret > 0);
  if (Math.max(...down) - Math.min(...down) > 3) found.push('too wide');
  const barre = shape.barre;
  if (barre) {
    const under = shape.frets.slice(barre.from, barre.to + 1);
    if (under.some((fret) => fret === null || fret < barre.fret)) found.push('barre over a gap');
  }
  const fingers = barre ? down.filter((fret) => fret > barre.fret).length + 1 : down.length;
  if (fingers > 4) found.push(`${fingers} fingers`);
  // The picture shows five frets from `baseFret` down.
  if (down.some((fret) => fret < shape.baseFret || fret > shape.baseFret + 4)) {
    found.push('outside the picture');
  }
  return found;
}

describe('guitarShapes (BR-18.14)', () => {
  it('finds a shape for every chord of every kind on every root, and over every bass', () => {
    expect(ALL.length).toBeGreaterThan(1100);
    expect(ALL.filter((name) => guitarShapes(name).length === 0)).toEqual([]);
  });

  it('never shows a wrong note, a wrong bass or a shape a hand cannot hold', () => {
    const wrong = ALL.flatMap((name) =>
      guitarShapes(name).flatMap((shape) =>
        faults(name, shape).map((fault) => `${name} ${text(shape)}: ${fault}`),
      ),
    );
    expect(wrong).toEqual([]);
  });

  it.each([
    ['C', 'x32010'],
    ['D', 'xx0232'],
    ['E', '022100'],
    ['G', '320003'],
    ['A', 'x02220'],
    ['Am', 'x02210'],
    ['Em', '022000'],
    ['Dm', 'xx0231'],
    ['F', '133211'],
    ['Fm', '133111'],
    ['Bm', 'x24432'],
    ['Bb', 'x13331'],
    ['F#m', '244222'],
    ['C#m', 'x46654'],
    ['Ab', '466544'],
    ['B7', 'x21202'],
    ['F#m7', '242222'],
    ['Bm7', 'x24232'],
    ['C#m7b5', 'x4545x'],
    ['Cadd9', 'x32030'],
    ['Dsus4', 'xx0233'],
    ['A7sus4', 'x02030'],
    ['E5', '022xxx'],
    ['A5', 'x022xx'],
    ['D5', 'xx023x'],
    ['G5', '355xxx'],
    ['A9', 'x02423'],
    ['C9', 'x3233x'],
    ['F9', '131213'],
    ['E7#9', 'x7678x'],
    ['E7sus4', '020200'],
    ['Emaj7', '021100'],
    ['F#m7b5', '2x221x'],
    ['Cdim7', 'x3424x'],
    ['Gsus2', '300033'],
    ['Csus4', 'x33011'],
    ['Gsus4', '330013'],
    ['Csus2', 'x30013'],
    ['G7sus4', '330011'],
    ['D/F#', '200232'],
    ['G/D', 'xx0003'],
    ['C/G', '332010'],
    ['D/A', 'x00232'],
    ['F/C', 'x33211'],
    ['G/B', 'x20003'],
    ['Am/G', '302210'],
  ])('the first shape of %s is the one players use: %s', (name, frets) => {
    expect(text(guitarShapes(name)[0])).toBe(frets);
  });

  it('offers other places on the neck, each one different', () => {
    for (const name of ['C', 'Am7', 'E7#9', 'F6/9']) {
      const shapes = guitarShapes(name).map(text);
      expect(shapes).toHaveLength(3);
      expect(new Set(shapes).size).toBe(3);
    }
  });

  it('draws a barre where one finger lies across, and none on an open D', () => {
    expect(guitarShapes('F')[0]).toMatchObject({ barre: { fret: 1, from: 0, to: 5 }, baseFret: 1 });
    expect(guitarShapes('Bm')[0]).toMatchObject({ barre: { fret: 2, from: 1, to: 5 } });
    expect(guitarShapes('D')[0]?.barre).toBeNull();
    expect(guitarShapes('Eb')[0]).toMatchObject({ baseFret: 6 });
  });

  it('gives one chord the same shapes under both its names', () => {
    expect(guitarShapes('A#m7')).toEqual(guitarShapes('Bbm7'));
    expect(guitarShapes('B♭')).toEqual(guitarShapes('Bb'));
  });

  it('has none for a name it does not understand', () => {
    expect(guitarShapes('Hello')).toEqual([]);
    expect(guitarShapes('Csus9')).toEqual([]);
  });

  it('stays correct after more chords than it remembers', () => {
    const before = text(guitarShapes('F6/9')[0]);
    for (const name of ALL.slice(0, 600)) guitarShapes(name);
    expect(text(guitarShapes('F6/9')[0])).toBe(before);
  });
});

describe('describeGuitarShape', () => {
  it('says the shape string by string', () => {
    const shape = guitarShapes('C')[0];
    expect(shape && describeGuitarShape(shape)).toBe(
      'lowest string first: not played, 3, 2, open, 1, open',
    );
  });
});

describe('keyboardShape (BR-18.14)', () => {
  it('holds exactly the notes of the chord, the bass lowest, within three octaves', () => {
    const wrong = ALL.filter((name) => {
      const chord = readChord(name);
      const shape = keyboardShape(name);
      if (!chord || !shape) return true;
      const wanted = new Set([...chord.tones.map((tone) => tone.pitch), chord.bass]);
      const got = new Set(shape.keys.map(mod12));
      return (
        shape.keys.length !== wanted.size ||
        [...wanted].some((pitch) => !got.has(pitch)) ||
        mod12(shape.keys[0] ?? -1) !== chord.bass ||
        shape.keys.some((key) => key < 0 || key >= shape.octaves * 12) ||
        shape.octaves > 3
      );
    });
    expect(wrong).toEqual([]);
  });

  it.each([
    ['C', [0, 4, 7], 2],
    ['A', [9, 13, 16], 2],
    ['Cmaj9', [0, 4, 7, 11, 14], 2],
    ['Csus4', [0, 5, 7], 2],
    ['C/E', [4, 7, 12], 2],
    ['D/F#', [6, 9, 14], 2],
    ['C/D', [2, 12, 16, 19], 2],
    ['B13', [11, 15, 18, 21, 25, 32], 3],
  ])('%s', (name, keys, octaves) => {
    expect(keyboardShape(name)).toEqual({ keys, octaves });
  });

  it('has none for a name it does not understand', () => {
    expect(keyboardShape('Hello')).toBeNull();
  });
});
