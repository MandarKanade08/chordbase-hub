import { describe, expect, it } from 'vitest';
import {
  attachChords,
  chordProDetails,
  chordsInSheet,
  isChordLine,
  isChordToken,
  isFixedLayout,
  normalizeSheet,
  pairLines,
  parseSheet,
  type ChordWord,
  type SheetLine,
} from './sheet';

describe('isChordToken', () => {
  it.each([
    'C',
    'Am',
    'F#m',
    'Bb',
    'Am7',
    'Cmaj7',
    'Dsus4',
    'E7sus4',
    'G/B',
    'Em7/B',
    'C#m7b5',
    'Fadd9',
    'A7#9',
    'D5',
    'Bdim',
    'Caug',
    'F+',
    'Gm6',
    'Ebmaj7',
    'D#m',
    'A#m',
    'F#5',
  ])('%s is a chord', (token) => {
    expect(isChordToken(token)).toBe(true);
  });

  it.each(['Hello', 'Dad', 'Add', 'Gas', 'a', 'am', 'H', 'Cat', 'Em7/', 'A/H', '', 'Be', 'Face'])(
    '%j is not',
    (token) => {
      expect(isChordToken(token)).toBe(false);
    },
  );
});

describe('isChordLine', () => {
  it.each([
    'Am  G  F  E',
    'Am, G, F, E',
    '  C      G/B     Am7 ',
    '| Am | G | F | E |',
    'Am - G - F - E',
    'Am G F E x2',
    '(Am) (G)',
    'N.C.  Am',
    'F#  G#  D#m  B  C#',
    'A',
  ])('%j', (line) => {
    expect(isChordLine(line)).toBe(true);
  });

  it.each([
    'A day in the life',
    'Am I the only one',
    'Play Am then G',
    '| | |',
    'x2',
    '',
    '   ',
    'Chorus',
  ])('not %j', (line) => {
    expect(isChordLine(line)).toBe(false);
  });
});

describe('normalizeSheet', () => {
  it('uses Unix line ends, spaces for tabs, and trims what cannot be seen', () => {
    expect(normalizeSheet('\r\n\r\nAm\tG  \r\nwords here   \r\n\r\n\r\n')).toBe(
      'Am    G\nwords here',
    );
    expect(normalizeSheet('a\rb')).toBe('a\nb');
  });

  it('keeps leading spaces (chords over words depend on them) and up to two blank lines', () => {
    expect(normalizeSheet('    Am      G\nla la la')).toBe('    Am      G\nla la la');
    expect(normalizeSheet('a\n\n\n\n\n\nb')).toBe('a\n\n\nb');
  });

  it('is stable: normalising twice changes nothing', () => {
    const once = normalizeSheet('# Part\r\n\tAm  G \r\n\r\n\r\n\r\n\r\nwords\r\n');
    expect(normalizeSheet(once)).toBe(once);
  });
});

describe('parseSheet', () => {
  it('reads a medley: headings, labels, chord lines and words', () => {
    const sheet = [
      '# Dus Bahane',
      '[Intro]',
      'Am  G  F  E',
      '',
      'Verse 1:',
      'Am          G',
      'first line of words',
      '',
      '## O O Jaane Jaana',
      'Chorus',
      'F  E',
    ].join('\n');
    expect(parseSheet(sheet)).toEqual([
      { kind: 'heading', text: 'Dus Bahane' },
      { kind: 'label', text: 'Intro' },
      { kind: 'chords', text: 'Am  G  F  E' },
      { kind: 'blank' },
      { kind: 'label', text: 'Verse 1' },
      { kind: 'chords', text: 'Am          G' },
      { kind: 'text', text: 'first line of words' },
      { kind: 'blank' },
      { kind: 'heading', text: 'O O Jaane Jaana' },
      { kind: 'label', text: 'Chorus' },
      { kind: 'chords', text: 'F  E' },
    ]);
  });

  it('keeps the spacing of chord and word lines exactly', () => {
    expect(parseSheet('    C       G\n  words under them')).toEqual([
      { kind: 'chords', text: '    C       G' },
      { kind: 'text', text: '  words under them' },
    ]);
  });

  it('knows Hindi section names and labels in brackets', () => {
    expect(parseSheet('Chorus x2\nMukhda\nAntara 2:\n[Pre-chorus]\n[Am]\nBridge (soft)')).toEqual([
      { kind: 'label', text: 'Chorus x2' },
      { kind: 'label', text: 'Mukhda' },
      { kind: 'label', text: 'Antara 2' },
      { kind: 'label', text: 'Pre-chorus' },
      { kind: 'chords', text: '[Am]' },
      { kind: 'label', text: 'Bridge (soft)' },
    ]);
  });

  it('treats everything else as words, including lines that only look like markup', () => {
    expect(
      parseSheet('#hashtag\nVerse of my life goes on and on\nchorus line one\n<b>bold</b>'),
    ).toEqual([
      { kind: 'text', text: '#hashtag' },
      { kind: 'text', text: 'Verse of my life goes on and on' },
      { kind: 'text', text: 'chorus line one' },
      { kind: 'text', text: '<b>bold</b>' },
    ]);
  });

  it('is empty for an empty sheet', () => {
    expect(parseSheet('')).toEqual([]);
    expect(parseSheet('  \n \n')).toEqual([]);
  });
});

/** Every part's words in order: what the line says once the chords are taken away. */
const wordsOf = (words: ChordWord[]) =>
  words
    .flat()
    .map((part) => part.text)
    .join('');
const chordsOf = (words: ChordWord[]) =>
  words
    .flat()
    .map((part) => part.chord)
    .filter(Boolean);

describe('attachChords', () => {
  it('cuts a line where its chords fall and keeps each word whole', () => {
    expect(
      attachChords('Hello world', [
        { at: 0, chord: 'Am' },
        { at: 6, chord: 'G' },
      ]),
    ).toEqual([[{ chord: 'Am', text: 'Hello ' }], [{ chord: 'G', text: 'world' }]]);
  });

  it('keeps a chord inside a word with that word', () => {
    expect(attachChords('Hello', [{ at: 3, chord: 'Am' }])).toEqual([
      [
        { chord: '', text: 'Hel' },
        { chord: 'Am', text: 'lo' },
      ],
    ]);
  });

  it('lets a wide chord take the following words along, so words keep their spacing', () => {
    expect(attachChords('a b c d', [{ at: 0, chord: 'F#m7' }])).toEqual([
      [{ chord: 'F#m7', text: 'a b c ' }],
      [{ chord: '', text: 'd' }],
    ]);
    // …but never past the next chord.
    expect(
      attachChords('a b c d', [
        { at: 0, chord: 'F#m7' },
        { at: 2, chord: 'G' },
      ]),
    ).toEqual([
      [{ chord: 'F#m7', text: 'a ' }],
      [{ chord: 'G', text: 'b ' }],
      [{ chord: '', text: 'c ' }],
      [{ chord: '', text: 'd' }],
    ]);
  });

  it('puts chords past the end of the words on their own, and shares one spot between two', () => {
    expect(
      attachChords('la', [
        { at: 8, chord: 'G' },
        { at: 0, chord: 'C' },
        { at: 0, chord: 'D' },
      ]),
    ).toEqual([[{ chord: 'C D', text: 'la' }], [{ chord: 'G', text: '' }]]);
    expect(attachChords('', [{ at: 0, chord: 'C' }])).toEqual([[{ chord: 'C', text: '' }]]);
    expect(attachChords('', [])).toEqual([]);
  });

  it('keeps leading spaces and loses no character', () => {
    const words = attachChords('  hi there', [{ at: 2, chord: 'D' }]);
    expect(words).toEqual([
      [{ chord: '', text: '  ' }],
      [{ chord: 'D', text: 'hi ' }],
      [{ chord: '', text: 'there' }],
    ]);
    expect(wordsOf(words)).toBe('  hi there');
  });
});

describe('parseSheet: ChordPro (BR-18.13)', () => {
  it('reads chords written inside the words', () => {
    expect(parseSheet('[Am]Hello [G]world')).toEqual([
      {
        kind: 'lyrics',
        words: [[{ chord: 'Am', text: 'Hello ' }], [{ chord: 'G', text: 'world' }]],
      },
    ]);
    const [midWord] = parseSheet('Hel[Am]lo dar[G/B]ling') as [
      Extract<SheetLine, { kind: 'lyrics' }>,
    ];
    expect(wordsOf(midWord.words)).toBe('Hello darling');
    expect(chordsOf(midWord.words)).toEqual(['Am', 'G/B']);
    // Each word stays one piece.
    expect(midWord.words).toHaveLength(2);
  });

  it('reads bracketed chords with nothing sung under them as a line of chords', () => {
    expect(parseSheet('[Am] [G]  [F]')).toEqual([{ kind: 'chords', text: 'Am  G  F' }]);
  });

  it('leaves brackets that hold no chord in the words', () => {
    expect(parseSheet('la la [x2]')).toEqual([{ kind: 'text', text: 'la la [x2]' }]);
    expect(parseSheet('one [softly] two')).toEqual([{ kind: 'text', text: 'one [softly] two' }]);
    const [line] = parseSheet('[Am]Hello [softly] world') as [
      Extract<SheetLine, { kind: 'lyrics' }>,
    ];
    expect(wordsOf(line.words)).toBe('Hello [softly] world');
    expect(chordsOf(line.words)).toEqual(['Am']);
  });

  it('keeps bar marks and "no chord" between chords', () => {
    const [line] = parseSheet('[N.C.]Wait [Am]for it') as [Extract<SheetLine, { kind: 'lyrics' }>];
    expect(chordsOf(line.words)).toEqual(['N.C.', 'Am']);
  });

  it('shows the directives that mean something on screen and drops the ones that do not', () => {
    const sheet = [
      '{title: Perfect}',
      '{subtitle: Ed Sheeran}',
      '{key: G}',
      '{capo: 2}',
      '{tempo: 96}',
      '{comment: softly}',
      '{c: Bridge}',
      '{start_of_chorus}',
      '[G]Baby [Em]I',
      '{end_of_chorus}',
      '{sov: Verse 2}',
      '{eov}',
      '{chorus}',
      '{x_custom: anything}',
      '{title:}',
    ].join('\n');
    expect(parseSheet(sheet)).toEqual([
      { kind: 'heading', text: 'Perfect' },
      { kind: 'text', text: 'Ed Sheeran' },
      { kind: 'label', text: 'softly' },
      { kind: 'label', text: 'Bridge' },
      { kind: 'label', text: 'Chorus' },
      { kind: 'lyrics', words: [[{ chord: 'G', text: 'Baby ' }], [{ chord: 'Em', text: 'I' }]] },
      { kind: 'label', text: 'Verse 2' },
      { kind: 'label', text: 'Chorus' },
      // A directive that needs a value and has none is not one: it stays as typed.
      { kind: 'text', text: '{title:}' },
    ]);
  });

  it('never hides a chord, or a bare word, that a member put in braces', () => {
    // ChordPro would read `{C}` as an empty comment and `{G}` as "grid"; here both are text.
    const lines = ['{C}', '{G}', '{c}', '{t}', '{Em}', '{key}', '{capo}', '{st}', '{comment}'];
    expect(parseSheet(lines.join('\n'))).toEqual(lines.map((text) => ({ kind: 'text', text })));
    // With a value they are directives as usual.
    expect(parseSheet('{C: softly}\n{key: G}\n{G}')).toEqual([
      { kind: 'label', text: 'softly' },
      { kind: 'text', text: '{G}' },
    ]);
  });

  it('keeps a remark in brackets in the words, also on a line that has chords', () => {
    const [line] = parseSheet('Hello [...] world [Am]again [-] and [x2]') as [
      Extract<SheetLine, { kind: 'lyrics' }>,
    ];
    expect(wordsOf(line.words)).toBe('Hello [...] world again [-] and ');
    // Only the chord, and the repeat mark that belongs with chords, are lifted out.
    expect(chordsOf(line.words)).toEqual(['Am', 'x2']);
  });

  it('keeps braces it does not know as the words typed: nothing a member wrote disappears', () => {
    expect(parseSheet('{repeat twice}\n{unknown}\n{ not closed')).toEqual([
      { kind: 'text', text: '{repeat twice}' },
      { kind: 'text', text: '{unknown}' },
      { kind: 'text', text: '{ not closed' },
    ]);
  });

  it('reads the sheets the band already has exactly as before', () => {
    const sheet = '# Part\n[Chorus]\n[Am]\nAm  G\nwords here\nVerse 2:\n(Am) (G)';
    expect(parseSheet(sheet).map((line) => line.kind)).toEqual([
      'heading',
      'label',
      'chords',
      'chords',
      'text',
      'label',
      'chords',
    ]);
  });
});

describe('chordProDetails', () => {
  it('finds the key, capo and tempo a sheet states about itself', () => {
    expect(chordProDetails('{title: X}\r\n{key: F#m}\n{capo: 2}\n{tempo: 96}\n[G]la')).toEqual({
      key: 'F#m',
      capo: 2,
      tempo: 96,
    });
  });

  it('ignores values the app would refuse, and takes the first of each', () => {
    expect(chordProDetails('{key: H}\n{capo: 0}\n{capo: 12}\n{tempo: 20}\n{tempo: fast}')).toEqual(
      {},
    );
    expect(chordProDetails('{key: G}\n{key: A}\n{capo: 3}\n{capo: 5}')).toEqual({
      key: 'G',
      capo: 3,
    });
  });

  it('finds nothing in a sheet without directives', () => {
    expect(chordProDetails('Am  G\nwords')).toEqual({});
    expect(chordProDetails('')).toEqual({});
  });
});

describe('pairLines (BR-18.11)', () => {
  const pair = (chords: string, text: string) =>
    pairLines([
      { kind: 'chords', text: chords },
      { kind: 'text', text },
    ]);

  it('attaches each chord to the place it was typed over', () => {
    expect(pair('Am          G', 'first line of words')).toEqual([
      {
        kind: 'lyrics',
        words: [
          [{ chord: 'Am', text: 'first ' }],
          [{ chord: '', text: 'line ' }],
          [
            { chord: '', text: 'o' },
            { chord: 'G', text: 'f ' },
          ],
          [{ chord: '', text: 'words' }],
        ],
      },
    ]);
  });

  it('keeps chords typed further right than the words end, at their distance', () => {
    expect(pair('C       G', 'la')).toEqual([
      {
        kind: 'lyrics',
        words: [[{ chord: 'C', text: 'la      ' }], [{ chord: 'G', text: '' }]],
      },
    ]);
  });

  it('lets a row of chords after a short line of words break between the chords', () => {
    const [line] = pair('G              D              Em             C', 'Yeah') as [
      Extract<SheetLine, { kind: 'lyrics' }>,
    ];
    expect(chordsOf(line.words)).toEqual(['G', 'D', 'Em', 'C']);
    // Each chord is a piece of its own, none wider than the gap it was typed with: on a phone
    // the line wraps instead of pushing the page sideways.
    expect(line.words).toHaveLength(4);
    for (const word of line.words) {
      expect(word.map((part) => part.text).join('').length).toBeLessThanOrEqual(15);
    }
    expect(wordsOf(line.words).trimEnd()).toBe('Yeah');
  });

  it('starts a new piece for a chord typed over the gap between two words', () => {
    // `G` stands over the space between the two words.
    const [line] = pair('C   G', 'they are') as [Extract<SheetLine, { kind: 'lyrics' }>];
    expect(line.words).toEqual([[{ chord: 'C', text: 'they' }], [{ chord: 'G', text: ' are' }]]);
  });

  it('takes bar marks and repeats along with the chords', () => {
    const [line] = pair('| Am   | G  x2', 'one two three') as [
      Extract<SheetLine, { kind: 'lyrics' }>,
    ];
    expect(chordsOf(line.words)).toEqual(['|', 'Am', '|', 'G', 'x2']);
    expect(wordsOf(line.words).trimEnd()).toBe('one two three');
  });

  it('counts a letter with its marks as one place, so no character is split', () => {
    const text = 'नमस्ते दुनिया कैसे हो';
    for (const chords of ['Am  G', 'C   D   E   F   G', ' Am G C D E F G A B C']) {
      const [line] = pair(chords, text) as [Extract<SheetLine, { kind: 'lyrics' }>];
      expect(wordsOf(line.words).trimEnd()).toBe(text);
      for (const part of line.words.flat()) {
        // A part that began with a combining mark would show a dotted circle on screen.
        expect(part.text, `${chords} / ${part.text}`).not.toMatch(/^\p{M}/u);
      }
    }
  });

  it('leaves everything else as it is', () => {
    const lines: SheetLine[] = [
      { kind: 'heading', text: 'Part' },
      { kind: 'chords', text: 'Am  G' },
      { kind: 'chords', text: 'F  E' },
      { kind: 'blank' },
      { kind: 'text', text: 'words without chords' },
      { kind: 'chords', text: 'Am' },
      { kind: 'label', text: 'Chorus' },
      { kind: 'lyrics', words: [[{ chord: 'C', text: 'la' }]] },
      { kind: 'chords', text: 'G' },
    ];
    expect(pairLines(lines)).toEqual(lines);
  });

  it('never pairs chords with tablature, which must keep its layout', () => {
    const lines: SheetLine[] = [
      { kind: 'chords', text: 'Am' },
      { kind: 'text', text: 'e|---0---2---3---|' },
    ];
    expect(pairLines(lines)).toEqual(lines);
  });

  it('does not change the lines it was given', () => {
    const lines: SheetLine[] = [
      { kind: 'chords', text: 'Am' },
      { kind: 'text', text: 'la' },
    ];
    const copy = structuredClone(lines);
    pairLines(lines);
    expect(lines).toEqual(copy);
  });
});

describe('isFixedLayout', () => {
  it.each(['e|---0---2---|', 'G|--------|', '| Am | G | F |', '=====', 'la ___ la'])(
    '%j keeps its layout',
    (line) => {
      expect(isFixedLayout(line)).toBe(true);
    },
  );

  it.each(['words - with a dash', 'well-known', 'a | b', ''])('%j may wrap', (line) => {
    expect(isFixedLayout(line)).toBe(false);
  });
});

describe('tidying a sheet does not slow down on hostile input (NFR-08)', () => {
  it('handles the largest accepted body of nothing but padding quickly', () => {
    const inputs = [
      `${' '.repeat(60_000)}x`,
      `${'\n'.repeat(60_000)}x`,
      `x${' '.repeat(60_000)}`,
      `${')'.repeat(20_000)}x`,
      '('.repeat(20_000),
      // The ChordPro reader and the wrapping: brackets, braces and chords without end.
      '['.repeat(20_000),
      `${'[Am]'.repeat(5_000)}x`,
      `${'[Am'.repeat(6_000)}]`,
      `{${'a'.repeat(20_000)}`,
      `{a:${' '.repeat(20_000)}`,
      `{${' '.repeat(20_000)}}`,
      // A long run of spaces with something after it, so tidying cannot remove the run before
      // the directive reader sees it. A pattern with several stretches that can each match
      // spaces takes minutes on these; the reader goes through the line once.
      `{a:${' '.repeat(19_990)}x`,
      `{a${' '.repeat(19_990)}x`,
      `{a${' '.repeat(19_990)}b}`,
      `{a:${' '.repeat(19_990)}b}`,
      `{${' '.repeat(9_000)}a${' '.repeat(9_000)}:${' '.repeat(1_000)}b`,
    ];
    const started = performance.now();
    for (const input of inputs) {
      normalizeSheet(input);
      isChordLine(input);
      parseSheet(input);
      chordProDetails(input);
      pairLines([
        { kind: 'chords', text: 'Am '.repeat(6_000) },
        { kind: 'text', text: input.replaceAll('\n', ' ') },
      ]);
    }
    // These took over a second each before the fix; linear work is a few milliseconds.
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('still tidies exactly as before', () => {
    expect(normalizeSheet('  \n\n a  \n\n\n\n\n b\t\n \n')).toBe(' a\n\n\n b');
    expect(normalizeSheet('')).toBe('');
    expect(normalizeSheet(' \n \n')).toBe('');
    expect(isChordLine('((Am)) (G)')).toBe(true);
    expect(isChordLine('()')).toBe(false);
  });
});

describe('longer chord spellings on a line (BR-18.15)', () => {
  it.each(['Ebmaj7   F6/9   G', 'Am  C7(b9)  F', 'B♭  E♭', 'Dm7  G7(#9,b13), Cø', '(C7(b9)) G*'])(
    '%j is a line of chords',
    (line) => {
      expect(isChordLine(line)).toBe(true);
    },
  );

  it('still leaves words with brackets, stars and commas alone', () => {
    for (const line of ['A (hold)', 'Am (x', '** A Day **', 'G, then C7(b9)', 'C(2)', '[Am] G']) {
      expect(isChordLine(line)).toBe(false);
    }
  });

  it('reads them inside words too', () => {
    expect(parseSheet('[C7(b9)]Hello [B♭]world')).toEqual([
      {
        kind: 'lyrics',
        words: [[{ chord: 'C7(b9)', text: 'Hello ' }], [{ chord: 'B♭', text: 'world' }]],
      },
    ]);
  });
});

describe('chordsInSheet (BR-18.14)', () => {
  it('lists every chord once, in the order played, from chord lines and from words', () => {
    const lines = parseSheet(
      ['[Verse]', '| Am | G* | x2', 'Am I in here', '(F6/9)  G', '[C]la [Am]la [B♭]la'].join('\n'),
    );
    expect(chordsInSheet(lines)).toEqual(['Am', 'G', 'F6/9', 'C', 'Bb']);
    expect(chordsInSheet(pairLines(lines))).toEqual(['Am', 'G', 'F6/9', 'C', 'Bb']);
  });

  it('is empty for a sheet of words', () => {
    expect(chordsInSheet(parseSheet('only words\n\n# A heading'))).toEqual([]);
  });
});
