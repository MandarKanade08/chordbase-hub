import { csvRow, parseDelimited, type CsvRecord, type Delimiter } from '@/lib/csv';
import { DURATION_MAX_SECONDS } from '@/lib/music/duration';
import { readKey } from '@/lib/music/key';

// Bulk upload, step 1 (FR-20): the pasted text or the CSV file → a list of songs to review.
// Pure and free of zod, because it runs in the browser: nothing is sent anywhere before the member
// has something to review. It decides nothing about right or wrong; the server does that with the
// same rules as the add-song form.

/** What a list can say about a song, in the order of the template. */
export const IMPORT_FIELDS = [
  'title',
  'artist',
  'preferredKey',
  'genre',
  'tags',
  'chordUrl',
  'lyricsUrl',
  'youtubeUrl',
  'spotifyUrl',
  'notes',
  'duration',
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

/** A song as written in the list: text only, blank values left out. */
export type ImportValues = Partial<Record<ImportField, string>>;

export const IMPORT_LIMITS = {
  /** Songs in one upload. */
  rows: 500,
  /** Size of the list. Server Actions take 1 MB; the rest is room for how a list is sent. */
  bytes: 800_000,
  /** Size of the request that carries the list. */
  requestBytes: 950_000,
  /** Look-alikes shown for one song. */
  matches: 10,
} as const;

export interface ImportColumn {
  field: ImportField;
  /** The heading, the same as in the Songbook export, so an exported file can be read back. */
  heading: string;
  help: string;
  example: string;
}

export const IMPORT_COLUMNS: readonly ImportColumn[] = [
  { field: 'title', heading: 'Title', help: 'The only one you need.', example: 'Perfect' },
  { field: 'artist', heading: 'Artist', help: 'Helps to spot duplicates.', example: 'Ed Sheeran' },
  { field: 'preferredKey', heading: 'Preferred key', help: 'Like G, F#m or Bb.', example: 'G' },
  { field: 'genre', heading: 'Genre', help: 'One genre.', example: 'Pop' },
  { field: 'tags', heading: 'Tags', help: 'Up to 10, with ; between them.', example: 'slow; love' },
  {
    field: 'chordUrl',
    heading: 'Chords link',
    help: 'Starts with https://',
    example: 'https://…',
  },
  { field: 'lyricsUrl', heading: 'Lyrics link', help: 'Starts with https://', example: '' },
  { field: 'youtubeUrl', heading: 'YouTube link', help: 'Starts with https://', example: '' },
  { field: 'spotifyUrl', heading: 'Spotify link', help: 'Starts with https://', example: '' },
  { field: 'notes', heading: 'Notes', help: 'Anything the band should know.', example: 'Capo 1' },
  { field: 'duration', heading: 'Length', help: 'Minutes and seconds.', example: '4:23' },
];

export const HEADING_OF = Object.fromEntries(
  IMPORT_COLUMNS.map((column) => [column.field, column.heading]),
) as Record<ImportField, string>;

/** The heading line, for the template file and for "Copy headings". */
export const HEADING_LINE = csvRow(IMPORT_COLUMNS.map((column) => column.heading));

/** Starts with the UTF-8 marker, without which Excel reads and saves the file in another encoding. */
export const TEMPLATE_FILE = `\uFEFF${HEADING_LINE}\r\n`;

/** Other headings people (and AI tools) write for the same thing. Compared without spaces or case. */
const OTHER_HEADINGS: Record<ImportField, readonly string[]> = {
  title: ['song', 'songs', 'songname', 'songtitle', 'name', 'track'],
  artist: ['artists', 'singer', 'singers', 'band', 'artistname'],
  preferredKey: ['key', 'songkey'],
  genre: ['genres'],
  tags: ['tag'],
  chordUrl: ['chords', 'chordlink', 'chordurl', 'chordsurl'],
  lyricsUrl: ['lyrics', 'lyriclink', 'lyricsurl', 'lyricurl'],
  youtubeUrl: ['youtube', 'youtubeurl'],
  spotifyUrl: ['spotify', 'spotifyurl'],
  notes: ['note', 'comments', 'comment'],
  duration: ['duration', 'time'],
};

const headingKey = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const FIELD_OF_HEADING = new Map<string, ImportField>(
  IMPORT_COLUMNS.flatMap(({ field, heading }) =>
    [headingKey(heading), ...OTHER_HEADINGS[field]].map((key) => [key, field] as const),
  ),
);

export interface ReadSong {
  /** Where the song stands in the list, for messages such as "line 12". */
  line: number;
  values: ImportValues;
  /** The line could not be read safely; it has to be corrected before it can be added. */
  problem?: string;
  /** What was read differently from how it is written. */
  hints: string[];
}

export type ReadFailure =
  'empty' | 'no_heading' | 'no_title' | 'no_songs' | 'too_many' | 'too_large' | 'open_quote';

export type ReadListResult =
  | {
      ok: true;
      songs: ReadSong[];
      /** Headings the app has no place for. */
      ignored: string[];
      notices: string[];
    }
  | { ok: false; reason: ReadFailure; message: string };

const byteLength = (text: string) => new TextEncoder().encode(text).length;

/** Is the text over the size a list may have? Checks the cheap way first. */
function isTooLarge(text: string): boolean {
  if (text.length > IMPORT_LIMITS.bytes) return true;
  return text.length * 3 > IMPORT_LIMITS.bytes && byteLength(text) > IMPORT_LIMITS.bytes;
}

export const TOO_LARGE_MESSAGE =
  'This list is too large to upload in one go. Split it into two and upload them one after the other.';

const fail = (reason: ReadFailure, message: string): ReadListResult => ({
  ok: false,
  reason,
  message,
});

/**
 * Read a pasted list or the text of a CSV file. The first line must hold the headings; they are
 * recognised by name, in any order. With `withoutHeadings` (only ever on the member's request) the
 * columns are taken in the order of the template instead.
 */
export function readSongList(
  input: string,
  options: { withoutHeadings?: boolean } = {},
): ReadListResult {
  if (isTooLarge(input)) return fail('too_large', TOO_LARGE_MESSAGE);
  const { text, declared } = stripWrapping(input);
  if (text.trim() === '')
    return fail('empty', 'There is nothing here yet. Paste your songs first.');

  const delimiter = declared ?? chooseDelimiter(text, options.withoutHeadings ?? false);
  const parsed = parseDelimited(text, delimiter);
  if (!parsed.ok) {
    return fail(
      'open_quote',
      `A quotation mark (") opens on line ${parsed.line} and never closes, so the rest of the list cannot be read. Remove it, or add the closing one.`,
    );
  }
  const records = parsed.records.filter((record) => record.cells.some((cell) => cleanText(cell)));
  const first = records[0];
  if (!first) return fail('empty', 'There is nothing here yet. Paste your songs first.');

  let columns: (ImportField | null)[];
  const ignored: string[] = [];
  const notices: string[] = [];
  let body = records;
  if (options.withoutHeadings) {
    columns = [...IMPORT_FIELDS];
  } else {
    const headings = first.cells.map(cleanText);
    columns = headings.map((heading) => FIELD_OF_HEADING.get(headingKey(heading)) ?? null);
    if (columns.every((field) => field === null)) {
      return fail(
        'no_heading',
        'The first line has to name the columns, for example: Title,Artist. No heading was found there.',
      );
    }
    if (!columns.includes('title')) {
      return fail(
        'no_title',
        'There is no Title column. Add the heading Title above the song names.',
      );
    }
    const seen = new Set<ImportField>();
    const repeated = new Set<ImportField>();
    columns = columns.map((field, index) => {
      if (field === null) {
        const name = headings[index];
        if (name) ignored.push(name);
        return null;
      }
      if (seen.has(field)) {
        repeated.add(field);
        return null;
      }
      seen.add(field);
      return field;
    });
    body = records.slice(1);
    for (const field of repeated) {
      notices.push(
        `There is more than one column for ${HEADING_OF[field]}. Only the first one was read.`,
      );
    }
    headings.forEach((heading, index) => {
      if (heading === '' && body.some((record) => cleanText(record.cells[index] ?? ''))) {
        notices.push(`Column ${index + 1} has no heading, so its values were not read.`);
      }
    });
  }
  if (body.length === 0) {
    return fail('no_songs', 'Only the headings are here. Add your songs below them, one per line.');
  }
  if (body.length > IMPORT_LIMITS.rows) {
    return fail(
      'too_many',
      `This list has ${body.length} songs. Upload at most ${IMPORT_LIMITS.rows} at a time.`,
    );
  }

  // "Hello, Goodbye" without quotation marks becomes two values, and when the list has columns to
  // spare nothing looks wrong. The space after the comma gives it away, unless this list has one
  // after every comma.
  const spaced = (record: CsvRecord) =>
    delimiter === ',' && record.cells.some((cell, index) => index > 0 && /^ +\S/.test(cell));
  const unusual =
    !spaced(first) && (body.length === 1 || body.filter(spaced).length * 2 <= body.length);
  const songs = body.map((record) => {
    const song = readSong(record, columns);
    if (unusual && spaced(record) && !song.problem) song.hints.push(SPLIT_HINT);
    return song;
  });
  if (text.includes('\uFFFD')) {
    notices.push(
      'Some letters in this list could not be read and show as \uFFFD. Save the file as “CSV UTF-8” and choose it again, or correct them here.',
    );
  }
  return { ok: true, songs, ignored, notices };
}

/**
 * Lines around the list that are not part of it: the UTF-8 marker, the ``` lines an AI chat puts
 * around a table, and Excel's `sep=;`. They are emptied, not removed, so line numbers stay true.
 */
function stripWrapping(input: string): { text: string; declared: Delimiter | null } {
  let text = input.startsWith('\uFEFF') ? input.slice(1) : input;
  text = text.replace(/^```.*$/gm, '');
  const declared = /^\s*sep=([,;\t])[ \t]*(?=\r|\n|$)/i.exec(text);
  if (!declared) return { text, declared: null };
  const lines = declared[0].replace(/[^\r\n]/g, '');
  return { text: lines + text.slice(declared[0].length), declared: declared[1] as Delimiter };
}

/** Tabs (copied cells), commas or semicolons: whichever makes the most sense of the first line. */
function chooseDelimiter(text: string, withoutHeadings: boolean): Delimiter {
  const start = text.trimStart();
  let best: Delimiter = '\t';
  let bestScore = -1;
  for (const delimiter of ['\t', ',', ';'] as const) {
    const parsed = parseDelimited(start, delimiter, 1);
    const cells = parsed.ok ? (parsed.records[0]?.cells ?? []) : [];
    const known = withoutHeadings
      ? 0
      : cells.filter((cell) => FIELD_OF_HEADING.has(headingKey(cleanText(cell)))).length;
    // Recognised headings decide; the number of cells settles a tie. A single column has one cell
    // whatever the delimiter, and then the tab wins: commas in a title stay in the title.
    const score = known * 1000 + Math.min(cells.length, 999);
    if (score > bestScore) {
      best = delimiter;
      bestScore = score;
    }
  }
  return best;
}

const SPLIT_HINT =
  'Check that every value is in its place: a comma inside a value needs quotation marks around the value.';

/** A “ that opens in one value and closes in a later one: the quotation marks were not plain ones. */
function splitByCurlyQuotes(cells: readonly string[]): boolean {
  const open = cells.findIndex((cell) => /^\s*[“„]/.test(cell) && !cell.includes('”'));
  return open !== -1 && cells.slice(open + 1).some((cell) => cell.trimEnd().endsWith('”'));
}

/** Words made only of question marks: what is left of Hindi after Excel's plain "CSV". */
const LOST_LETTERS = /(?:^|[\s([-])\?{2,}(?=$|[\s)\].,;-])/;
const WORDS: readonly ImportField[] = ['title', 'artist', 'genre', 'tags'];

function readSong(record: CsvRecord, columns: readonly (ImportField | null)[]): ReadSong {
  const raw: ImportValues = {};
  record.cells.forEach((cell, index) => {
    const field = columns[index];
    if (field) raw[field] = cell;
  });
  const { values, hints } = cleanValues(raw);
  const song: ReadSong = { line: record.line, values, hints };
  if (record.cells.slice(columns.length).some((cell) => cleanText(cell))) {
    song.problem =
      'This line has more values than there are columns, so they may be in the wrong place. A value that contains a comma (or a semicolon, if those separate your columns) needs quotation marks around it. Check every value.';
  } else if (
    record.looseQuote ||
    IMPORT_FIELDS.some((field) => field !== 'notes' && /[\r\n]/.test(raw[field]?.trim() ?? ''))
  ) {
    song.problem =
      'A quotation mark (") is missing or in the wrong place here, so several songs may have run together. Check every value, or correct the list and start over.';
  } else if (splitByCurlyQuotes(record.cells)) {
    song.problem =
      'The quotation marks here are curly (“ ”), so the comma between them split the value. Use straight ones ("), or correct the values here.';
  } else if (WORDS.some((field) => LOST_LETTERS.test(values[field] ?? ''))) {
    song.problem =
      'Some letters were lost when the file was saved and show as question marks. Type them again, or save the file as “CSV UTF-8” and start over.';
  }
  return song;
}

/** Control characters have no place in a song; PostgreSQL refuses NUL outright. */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/** A value on one line, without surrounding or repeated white space. */
function cleanText(text: string): string {
  return text.replace(CONTROL, '').split(/\s/).filter(Boolean).join(' ');
}

/** Notes may have several lines. */
function cleanNotes(text: string): string {
  return text
    .replace(CONTROL, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
}

/** What lists say for "I do not know". In a title it could be the title, so it stays there. */
const NOTHING = new Set(['-', '–', '—', 'n/a', 'null', 'undefined']);

/**
 * Tidy the values of one song: what a list, a spreadsheet or our own export writes differently
 * from the form. Run in the browser when a list is read or a row is edited, and again on the
 * server, which trusts nothing it is sent. Running it twice changes nothing.
 */
export function cleanValues(raw: ImportValues): { values: ImportValues; hints: string[] } {
  const values: ImportValues = {};
  const hints: string[] = [];
  for (const field of IMPORT_FIELDS) {
    const given = raw[field];
    if (typeof given !== 'string') continue;
    let value = field === 'notes' ? cleanNotes(given) : cleanText(given);
    // The export puts a ' before a value a spreadsheet would run as a formula (NFR-08).
    value = value.replace(/^'+(?=[=+\-@])/, '');
    if (field !== 'title' && NOTHING.has(value.toLowerCase())) value = '';
    if (value === '') continue;
    if (field === 'preferredKey') {
      // In a list written in capitals this may have been meant as minor.
      if (/^[A-G][#b]?M$/.test(value)) {
        hints.push(`Key ${value} was read as ${readKey(value)} major. For minor write a small m.`);
      }
      value = readKey(value);
    }
    if (field === 'tags') value = value.split(/[;,]/).map(cleanText).filter(Boolean).join(', ');
    if (field === 'duration') {
      const length = readLength(value);
      if (length.hint) hints.push(length.hint);
      value = length.value;
    }
    if (field.endsWith('Url') && /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]|$)/i.test(value)) {
      value = `https://${value}`;
    }
    if (value !== '') values[field] = value;
  }
  return { values, hints };
}

/**
 * A length as spreadsheets write it. They take `3:45` for a time of day and may save it as
 * `03:45:00`. A song that long is not allowed (two hours at most), so it is read as minutes and
 * seconds. Up to two hours both are possible, and our own export writes 65 minutes as `1:05:00`:
 * that is kept as written. Either way the row says how it was read.
 */
function readLength(text: string): { value: string; hint?: string } {
  const match = /^(\d{1,2}):([0-5]\d):([0-5]\d)$/.exec(text);
  if (!match) return { value: text };
  const [hours, minutes, seconds] = [Number(match[1]), match[2] ?? '', match[3] ?? ''];
  if (hours === 0) return { value: `${Number(minutes)}:${seconds}` };
  const asWritten = `${hours}:${minutes}:${seconds}`;
  const asSong = `${hours}:${minutes}`;
  if (seconds !== '00') return { value: asWritten };
  if (hours * 3600 + Number(minutes) * 60 <= DURATION_MAX_SECONDS) {
    return {
      value: asWritten,
      hint: `Length ${text} was read as ${hours} h ${Number(minutes)} min. If the song is ${asSong} long, correct it.`,
    };
  }
  return { value: asSong, hint: `Length ${text} was read as ${asSong} (minutes and seconds).` };
}
