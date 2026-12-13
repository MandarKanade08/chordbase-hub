import { describe, expect, it } from 'vitest';
import { isChordLine, isChordToken, normalizeSheet, parseSheet } from './sheet';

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

describe('tidying a sheet does not slow down on hostile input (NFR-08)', () => {
  it('handles the largest accepted body of nothing but padding quickly', () => {
    const inputs = [
      `${' '.repeat(60_000)}x`,
      `${'\n'.repeat(60_000)}x`,
      `x${' '.repeat(60_000)}`,
      `${')'.repeat(20_000)}x`,
      '('.repeat(20_000),
    ];
    const started = performance.now();
    for (const input of inputs) {
      normalizeSheet(input);
      isChordLine(input);
      parseSheet(input);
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
