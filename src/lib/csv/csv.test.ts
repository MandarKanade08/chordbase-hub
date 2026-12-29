import { describe, expect, it } from 'vitest';
import { csvRow, decodeTextFile, parseDelimited, type Delimiter } from './index';

const cells = (text: string, delimiter: Delimiter = ',') => {
  const result = parseDelimited(text, delimiter);
  if (!result.ok) throw new Error(`open quote on line ${result.line}`);
  return result.records.map((record) => record.cells);
};
const bytes = (...values: number[]) => new Uint8Array(values);

describe('parseDelimited', () => {
  it('splits values and lines, whatever the line end', () => {
    expect(cells('a,b\nc,d')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(cells('a,b\r\nc,d\r\n')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(cells('a\rb')).toEqual([['a'], ['b']]);
    expect(cells('a\tb, c', '\t')).toEqual([['a', 'b, c']]);
  });

  it('keeps empty values and empty lines', () => {
    expect(cells('a,,b,')).toEqual([['a', '', 'b', '']]);
    expect(cells('a\n\nb')).toEqual([['a'], [''], ['b']]);
    expect(cells('')).toEqual([]);
  });

  it('reads quoted values with delimiters, quotes and line breaks in them', () => {
    expect(cells('"Hello, Goodbye",x')).toEqual([['Hello, Goodbye', 'x']]);
    expect(cells('"say ""hi""",""')).toEqual([['say "hi"', '']]);
    expect(cells('"one\r\ntwo",x')).toEqual([['one\r\ntwo', 'x']]);
    expect(cells('a, "b, c"')).toEqual([['a', 'b, c']]);
  });

  it('is lenient about quotes that are not CSV', () => {
    expect(cells('12" mix,6" nails')).toEqual([['12" mix', '6" nails']]);
    expect(cells('"Heroes" (live),x')).toEqual([['Heroes (live)', 'x']]);
  });

  it('marks a value that goes on after its closing quote', () => {
    const loose = (text: string) => {
      const result = parseDelimited(text, ',');
      return result.ok && result.records.map((record) => record.looseQuote ?? false);
    };
    expect(loose('"a",b\n"a" ,b\n a,b\n12" mix')).toEqual([false, false, false, false]);
    expect(loose('"a" x,b')).toEqual([true]);
    expect(loose('"a,b\nc,d\n"e",f')).toEqual([true]);
  });

  it('counts lines through quoted line breaks', () => {
    const result = parseDelimited('t\n"a\nb"\nc', ',');
    expect(result.ok && result.records.map((r) => r.line)).toEqual([1, 2, 4]);
    const windows = parseDelimited('t\r\n"a\r\nb"\r\nc', ',');
    expect(windows.ok && windows.records.map((r) => r.line)).toEqual([1, 2, 4]);
  });

  it('says where a quote that never closes was opened', () => {
    expect(parseDelimited('a\nb,"c\nd\ne', ',')).toEqual({ ok: false, line: 2 });
  });

  it('can stop after the first records', () => {
    const result = parseDelimited('a\nb\n"never closed', ',', 2);
    expect(result.ok && result.records.length).toBe(2);
  });

  it('stays fast on hostile text', () => {
    const started = performance.now();
    for (const text of [
      ' '.repeat(800_000),
      '"'.repeat(800_000),
      ','.repeat(800_000),
      '" '.repeat(400_000),
      '\n'.repeat(800_000),
    ]) {
      parseDelimited(text, ',');
    }
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});

describe('csvRow', () => {
  it('quotes only what needs it, and reads back the same', () => {
    expect(csvRow(['a', 'b c'])).toBe('a,b c');
    const values = ['a,b', 'say "hi"', 'x;y', 'two\nlines', ''];
    expect(cells(csvRow(values))).toEqual([values]);
  });
});

describe('decodeTextFile', () => {
  const utf8 = (text: string) => new TextEncoder().encode(text);

  it('reads UTF-8 with and without its marker', () => {
    expect(decodeTextFile(utf8('केसरिया'))).toEqual({ ok: true, text: 'केसरिया', guessed: false });
    expect(decodeTextFile(utf8('\uFEFFTitle'))).toMatchObject({ text: 'Title', guessed: false });
  });

  it('reads UTF-16, which Excel calls Unicode text', () => {
    expect(decodeTextFile(bytes(0xff, 0xfe, 0x41, 0x00, 0x15, 0x09))).toMatchObject({
      text: 'Aक',
      guessed: false,
    });
    expect(decodeTextFile(bytes(0xfe, 0xff, 0x00, 0x41))).toMatchObject({ text: 'A' });
  });

  it('reads anything else as Windows text and says that it guessed', () => {
    expect(decodeTextFile(bytes(0x42, 0x65, 0x79, 0x6f, 0x6e, 0x63, 0xe9))).toEqual({
      ok: true,
      text: 'Beyoncé',
      guessed: true,
    });
  });

  it('refuses workbooks and other binary files by their content', () => {
    expect(decodeTextFile(bytes(0x50, 0x4b, 0x03, 0x04, 0x14))).toEqual({
      ok: false,
      reason: 'spreadsheet',
    });
    expect(decodeTextFile(bytes(0xd0, 0xcf, 0x11, 0xe0))).toMatchObject({ reason: 'spreadsheet' });
    expect(decodeTextFile(bytes(0x89, 0x50, 0x4e, 0x47, 0x00, 0x00))).toEqual({
      ok: false,
      reason: 'not_text',
    });
  });

  it('reads an empty file as empty text', () => {
    expect(decodeTextFile(bytes())).toEqual({ ok: true, text: '', guessed: false });
  });
});
