// Reading and writing delimited text (CSV, or cells copied from a spreadsheet) without a library.
// Pure functions that also run in the browser. Everything here treats the text as untrusted: it is
// only ever split into strings, never evaluated, and every step takes time proportional to its
// length, so a hostile file cannot hang the page.

export type Delimiter = '\t' | ',' | ';';

export interface CsvRecord {
  /** The line of the text the record starts on, counted from 1. */
  line: number;
  cells: string[];
  /**
   * A quoted value has more text after its closing quote. Usually harmless (`"Heroes" live`), but
   * it is also what a missing quote looks like, which may have joined several lines into one.
   */
  looseQuote?: true;
}

export type CsvParseResult =
  | { ok: true; records: CsvRecord[] }
  /** A quoted value that never ends; `line` is where it starts. */
  | { ok: false; line: number };

/**
 * Split delimited text into records (RFC 4180, read leniently): a value may be wrapped in double
 * quotes and then hold delimiters, line breaks and doubled quotes. A quote in the middle of a
 * value is an ordinary character. Any line end works. Empty lines give a record with one empty
 * cell. `maxRecords` stops early, for looking at the first line only.
 */
export function parseDelimited(
  text: string,
  delimiter: Delimiter,
  maxRecords = Number.POSITIVE_INFINITY,
): CsvParseResult {
  const records: CsvRecord[] = [];
  let line = 1;
  let i = 0;
  while (i < text.length && records.length < maxRecords) {
    const record: CsvRecord = { line, cells: [] };
    for (;;) {
      let cell = '';
      // Spaces before an opening quote (`a, "b, c"`) are not part of the value.
      let start = i;
      while (text[start] === ' ') start += 1;
      if (text[start] === '"') {
        const openedOn = line;
        i = start + 1;
        for (;;) {
          const quote = text.indexOf('"', i);
          if (quote === -1) return { ok: false, line: openedOn };
          cell += text.slice(i, quote);
          i = quote + 1;
          if (text[i] !== '"') break;
          cell += '"';
          i += 1;
        }
        line += countLineEnds(cell);
      }
      // The rest of the value up to the delimiter or the end of the line; after a closing quote
      // this is normally empty.
      const from = i;
      while (i < text.length && text[i] !== delimiter && text[i] !== '\n' && text[i] !== '\r') {
        i += 1;
      }
      const rest = text.slice(from, i);
      if (from > start && rest.trim() !== '') record.looseQuote = true;
      record.cells.push(cell + rest);
      if (text[i] !== delimiter) break;
      i += 1;
    }
    if (text[i] === '\r') i += 1;
    if (text[i] === '\n') i += 1;
    line += 1;
    records.push(record);
  }
  return { ok: true, records };
}

/** Line ends in a value: `\r\n` counts once, a lone `\r` or `\n` too. */
function countLineEnds(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\n' || (text[i] === '\r' && text[i + 1] !== '\n')) count += 1;
  }
  return count;
}

/** One line of comma-separated text; values that need quotes get them. */
export function csvRow(cells: readonly string[]): string {
  return cells
    .map((cell) => (/[",;\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell))
    .join(',');
}

export type DecodeResult =
  | {
      ok: true;
      text: string;
      /** The bytes were not UTF-8, so the letters were read by an older rule and may be wrong. */
      guessed: boolean;
    }
  | { ok: false; reason: 'spreadsheet' | 'not_text' };

const startsWith = (bytes: Uint8Array, signature: readonly number[]) =>
  signature.every((byte, index) => bytes[index] === byte);

/**
 * The text of a file. UTF-8 (with or without its marker) and UTF-16 with its marker, which is what
 * Excel's "Unicode text" is. Anything else is read as Windows-1252, the usual result of Excel's
 * plain "CSV", and marked as a guess. Workbooks (`.xlsx`, `.xls`) and other binary files are
 * recognised by their content, whatever the file is called, and refused.
 */
export function decodeTextFile(bytes: Uint8Array): DecodeResult {
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) || startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])) {
    return { ok: false, reason: 'spreadsheet' };
  }
  let text: string;
  let guessed = false;
  if (startsWith(bytes, [0xff, 0xfe])) {
    text = new TextDecoder('utf-16le').decode(bytes);
  } else if (startsWith(bytes, [0xfe, 0xff])) {
    text = new TextDecoder('utf-16be').decode(bytes);
  } else {
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder('windows-1252').decode(bytes);
      guessed = true;
    }
  }
  // Text files hold no NUL characters; pictures, PDFs and programs do.
  if (text.includes('\u0000')) return { ok: false, reason: 'not_text' };
  return { ok: true, text, guessed };
}
