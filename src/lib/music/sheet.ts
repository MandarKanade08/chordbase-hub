// Chord sheets (FR-18, ADR-0022): plain text, read line by line. No library and no markup
// language: what a member types or pastes is what the band sees, and the few rules below only
// decide how a line is shown. Pure functions, used by the editor preview and the play view alike.
//
//   # Dus Bahane          a heading: one part of a medley, or the song's name
//   [Chorus]  /  Verse 2: a label for a section
//   Am   G   F   E        a line made only of chords is shown stronger
//   [Am]Hello [G]world    ChordPro: chords written inside the words they belong to (ADR-0025)
//   {comment: softly}     the handful of ChordPro directives that mean something on screen
//   anything else         words, shown as typed (spaces are kept, so chords above words line up)

import { isChordToken, plainChord, splitChordLine } from './chord-name';

export { isChordToken };

export const SHEET_MAX_LENGTH = 20_000;

/** A stretch of words with the chord played where it starts. Either may be empty, never both. */
export interface ChordPart {
  chord: string;
  /** As typed, spaces included. */
  text: string;
}

/** One or more parts that must stay together when a line wraps: a word, with its chords. */
export type ChordWord = ChordPart[];

export type SheetLine =
  | { kind: 'heading'; text: string }
  | { kind: 'label'; text: string }
  | { kind: 'chords'; text: string }
  | { kind: 'text'; text: string }
  /** Words with their chords attached, so the line can wrap and each chord stays over its place. */
  | { kind: 'lyrics'; words: ChordWord[] }
  | { kind: 'blank' };

/**
 * The sheet as it is stored: Unix line ends, tabs as four spaces (a tab would break the
 * alignment of chords over words), no spaces at line ends, no blank lines at the start or end,
 * and never more than two blank lines in a row.
 */
export function normalizeSheet(body: string): string {
  // Done with loops and `trimEnd`, not with patterns like /\s+$/: on a long run of spaces those
  // take time that grows with the square of the length, and this runs on whatever is posted.
  const lines = body
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '    ')
    .split('\n')
    .map((line) => line.trimEnd());
  let start = 0;
  while (start < lines.length && lines[start] === '') start += 1;
  let end = lines.length;
  while (end > start && lines[end - 1] === '') end -= 1;

  const kept: string[] = [];
  let blanks = 0;
  for (const line of lines.slice(start, end)) {
    blanks = line === '' ? blanks + 1 : 0;
    if (blanks <= 2) kept.push(line);
  }
  return kept.join('\n');
}

// Things that sit between chords on a chord line without being chords.
const FILLER = /^(?:\|{1,2}:?|:?\|{1,2}|[-–—%/.]+|x\d+|\d+x|N\.?C\.?|->|→)$/i;
// Brackets and commas around chords: "(Am) (G)", "Am, G".
const BRACKETS = /^[(),]+$/;

/** A line that holds at least one chord and nothing that is not a chord or a bar/repeat mark. */
export function isChordLine(line: string): boolean {
  let chords = 0;
  for (const piece of splitChordLine(line)) {
    if (piece.kind === 'chord') chords += 1;
    else if (piece.kind === 'mark' && !BRACKETS.test(piece.text) && !FILLER.test(piece.text)) {
      return false;
    }
  }
  return chords > 0;
}

/** The stretches of a sheet that hold its chords, as typed. */
export function chordsAsTyped(lines: readonly SheetLine[]): string[] {
  return lines.flatMap((line) => {
    if (line.kind === 'chords') return [line.text];
    return line.kind === 'lyrics' ? line.words.flat().map((part) => part.chord) : [];
  });
}

/** The chords of a sheet by plain name, each once, in the order they are first played. */
export function chordsInSheet(lines: readonly SheetLine[]): string[] {
  const found = new Set<string>();
  for (const text of chordsAsTyped(lines)) {
    for (const piece of splitChordLine(text)) {
      if (piece.kind === 'chord') found.add(plainChord(piece.text));
    }
  }
  return [...found];
}

const SECTION_WORDS =
  'intro|verse|chorus|pre-?chorus|bridge|outro|solo|interlude|hook|instrumental|ending|break|mukhda|antara';
// The word, then at most a number, a short remark in brackets and a repeat mark: "Verse 2",
// "Bridge (soft)", "Chorus x2". Anything longer is a line of words that happens to start so.
const SECTION_LINE = new RegExp(
  `^(?:${SECTION_WORDS})(?:\\s+\\d{1,2})?(?:\\s*\\([^)]{1,24}\\))?(?:\\s+x\\d)?\\s*:?$`,
  'i',
);
const BRACKET_LINE = /^\[([^\][]{1,40})\]$/;

// ---- Chords attached to words -----------------------------------------------------------------

/** Where a chord sits in a line of words: `at` is an index into the text. */
interface ChordMark {
  at: number;
  chord: string;
}

/** Where each visible character starts. Letters with marks (accents, Devanagari vowel signs) are one. */
function characterStarts(text: string): number[] | null {
  // Plain ASCII: every character is one code unit, so the column is the index.
  if (/^[\x20-\x7e]*$/.test(text)) return null;
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') return null;
  const starts: number[] = [];
  for (const piece of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) {
    starts.push(piece.index);
  }
  return starts;
}

/**
 * Cut a line of words where its chords fall, and group the pieces into words (a word never
 * breaks across lines, and neither does a chord from the place it is played). A chord past the
 * end of the words stands on its own. A chord wider than the word under it takes the following
 * words along until it fits, so that words typed under chords keep their spacing.
 */
export function attachChords(text: string, marks: readonly ChordMark[]): ChordWord[] {
  const chordAt = new Map<number, string>();
  const trailing: string[] = [];
  for (const mark of [...marks].sort((x, y) => x.at - y.at)) {
    if (mark.at >= text.length) trailing.push(mark.chord);
    else {
      const at = Math.max(0, mark.at);
      const known = chordAt.get(at);
      // Two chords on the same spot ("[Am][G]word") share it.
      chordAt.set(at, known ? `${known} ${mark.chord}` : mark.chord);
    }
  }

  // Cut where a word starts and where a chord sits.
  const wordStart = new Set<number>([0]);
  for (let i = 1; i < text.length; i += 1) {
    if (text[i] !== ' ' && text[i - 1] === ' ') wordStart.add(i);
  }
  const cuts = [...new Set([...wordStart, ...chordAt.keys()])].sort((x, y) => x - y);

  const words: ChordWord[] = [];
  let index = 0;
  while (index < cuts.length && text.length > 0) {
    const start = cuts[index] as number;
    let next = index + 1;
    const chord = chordAt.get(start) ?? '';
    // A wide chord over a short word: take whole words along until there is room for it.
    while (
      chord &&
      next < cuts.length &&
      (cuts[next] as number) - start <= chord.length &&
      !chordAt.has(cuts[next] as number)
    ) {
      next += 1;
    }
    const part: ChordPart = { chord, text: text.slice(start, cuts[next] ?? text.length) };
    const last = words[words.length - 1];
    // A cut inside a word continues that word ("Hel|lo"). A cut in a gap (a chord typed over the
    // space between words, or past the end of them) starts a piece of its own: otherwise a row
    // of chords after a short line of words would be one piece wider than the screen.
    if (last && !wordStart.has(start) && text[start] !== ' ') last.push(part);
    else words.push([part]);
    index = next;
  }
  for (const chord of trailing) words.push([{ chord, text: '' }]);
  return words;
}

// A chord in brackets inside a line of words, as ChordPro writes it. Short on purpose: a longer
// bracket is a remark, and it keeps the scan linear on hostile input.
const INLINE_CHORD = /\[([^\][]{1,12})\]/g;
// What may stand in such brackets beside a chord: "no chord", a bar line, a repeat. Anything
// else in brackets ("[...]", "[softly]") is part of the words and stays there.
const INLINE_MARK = /^(?:\|{1,2}:?|:?\|{1,2}|x\d+|\d+x|N\.?C\.?|%)$/i;

/**
 * A line with ChordPro chords (`[Am]Hello [G]world`): the words without the brackets, and where
 * each chord sits. `null` when no bracket holds a chord: the line is then ordinary words.
 * Brackets that hold something else stay in the words as typed.
 */
function readInlineChords(raw: string): { text: string; marks: ChordMark[] } | null {
  if (!raw.includes('[')) return null;
  const marks: ChordMark[] = [];
  let text = '';
  let from = 0;
  let found = false;
  for (const match of raw.matchAll(INLINE_CHORD)) {
    const inner = (match[1] ?? '').trim();
    const chord = isChordToken(inner);
    if (!chord && !INLINE_MARK.test(inner)) continue;
    found ||= chord;
    text += raw.slice(from, match.index);
    marks.push({ at: text.length, chord: inner });
    from = match.index + match[0].length;
  }
  if (!found) return null;
  return { text: text + raw.slice(from), marks };
}

// ---- ChordPro directives ----------------------------------------------------------------------

/**
 * `{name}` or `{name: value}` taken apart. Read by hand, not with a pattern: a pattern for this
 * needs several stretches that can each match a run of spaces, and on a long line that does not
 * end in a brace it would try every way of sharing the run between them (NFR-08). `line` is
 * already trimmed.
 */
function splitDirective(line: string): { name: string; value: string } | null {
  if (line.length < 3 || !line.startsWith('{') || !line.endsWith('}')) return null;
  const inner = line.slice(1, -1);
  const colon = inner.indexOf(':');
  const name = (colon < 0 ? inner : inner.slice(0, colon)).trim().toLowerCase();
  if (name.length === 0 || name.length > 40 || !/^[a-z_]+$/.test(name)) return null;
  return { name, value: colon < 0 ? '' : inner.slice(colon + 1).trim() };
}

const COMMENT_DIRECTIVES = new Set(['comment', 'c', 'comment_italic', 'ci', 'comment_box', 'cb']);
const SECTION_STARTS: Record<string, string> = {
  start_of_chorus: 'Chorus',
  soc: 'Chorus',
  start_of_verse: 'Verse',
  sov: 'Verse',
  start_of_bridge: 'Bridge',
  sob: 'Bridge',
  start_of_tab: 'Tab',
  sot: 'Tab',
  start_of_grid: 'Grid',
  sog: 'Grid',
  chorus: 'Chorus',
};
// Marks that stand on their own and show nothing: the end of a section, a page or column break.
const SILENT_MARKS = new Set([
  ...['end_of_chorus', 'eoc', 'end_of_verse', 'eov', 'end_of_bridge', 'eob', 'end_of_tab'],
  ...['eot', 'end_of_grid', 'eog', 'new_page', 'np', 'new_physical_page', 'npp'],
  ...['column_break', 'colb', 'grid', 'no_grid', 'ng'],
]);
// Statements about the song or its printed layout: nothing to show in a line. They only count
// with a value (`{key: G}`); the bare word in braces is not a directive and stays visible. The
// key, capo and tempo among them are offered to the editor's own fields (`chordProDetails`).
const SILENT_SETTINGS = new Set([
  ...['key', 'capo', 'tempo', 'time', 'duration', 'year', 'album', 'composer', 'lyricist'],
  ...['copyright', 'meta', 'sorttitle', 'arranger', 'columns', 'col', 'define', 'chord'],
  ...['titles', 'pagetype', 'transpose', 'textfont', 'textsize', 'textcolour'],
  ...['chordfont', 'chordsize', 'chordcolour', 'tabfont', 'tabsize', 'tabcolour'],
]);

/**
 * A ChordPro directive line (`{title: Perfect}`, `{soc}`). Returns the line to show, `'skip'`
 * for one that shows nothing, or `null` when the braces hold something this reader does not
 * know: that stays visible as the words typed, as every unknown line does. A directive that
 * needs a value and has none is not known either, so a chord a member put in braces (`{C}`,
 * which ChordPro would read as an empty comment) never disappears.
 */
function readDirective(line: string): SheetLine | 'skip' | null {
  const directive = splitDirective(line);
  if (!directive) return null;
  const { name, value } = directive;
  const section = SECTION_STARTS[name];
  if (section) return { kind: 'label', text: value || section };
  if (SILENT_MARKS.has(name)) return 'skip';
  if (value === '') return null;
  if (name === 'title' || name === 't') return { kind: 'heading', text: value };
  if (name === 'subtitle' || name === 'st' || name === 'artist')
    return { kind: 'text', text: value };
  if (COMMENT_DIRECTIVES.has(name)) return { kind: 'label', text: value };
  if (SILENT_SETTINGS.has(name) || name.startsWith('x_')) return 'skip';
  return null;
}

export interface ChordProDetails {
  key?: string;
  capo?: number;
  tempo?: number;
}

/**
 * The key, capo and tempo a pasted ChordPro sheet states about itself (`{key: G}`, `{capo: 2}`,
 * `{tempo: 96}`), for the editor to put into its own fields. Values the app would refuse are
 * left out; the first of each kind wins.
 */
export function chordProDetails(body: string): ChordProDetails {
  const found: ChordProDetails = {};
  if (!body.includes('{')) return found;
  for (const raw of body.split(/\r\n?|\n/)) {
    const directive = splitDirective(raw.trim());
    if (!directive) continue;
    const { name, value } = directive;
    if (name === 'key' && found.key === undefined && /^[A-G](#|b)?m?$/.test(value)) {
      found.key = value;
    }
    const number = /^\d{1,3}$/.test(value) ? Number(value) : Number.NaN;
    if (name === 'capo' && found.capo === undefined && number >= 1 && number <= 11) {
      found.capo = number;
    }
    if (name === 'tempo' && found.tempo === undefined && number >= 30 && number <= 300) {
      found.tempo = number;
    }
  }
  return found;
}

// ---- Reading a sheet --------------------------------------------------------------------------

/** Read a sheet into lines the views can style. Never throws; unknown input is just text. */
export function parseSheet(body: string): SheetLine[] {
  if (body.trim() === '') return [];
  const lines: SheetLine[] = [];
  for (const raw of normalizeSheet(body).split('\n')) {
    const line = readLine(raw);
    if (line) lines.push(line);
  }
  return lines;
}

function readLine(raw: string): SheetLine | null {
  const line = raw.trim();
  if (line === '') return { kind: 'blank' };

  const heading = /^#{1,3}\s+(.+)$/.exec(line);
  if (heading?.[1]) return { kind: 'heading', text: heading[1].trim() };

  if (line.startsWith('{')) {
    const directive = readDirective(line);
    if (directive === 'skip') return null;
    if (directive) return directive;
  }

  const bracket = BRACKET_LINE.exec(line);
  if (bracket?.[1]) {
    // "[Am]" on its own is a chord, "[Chorus]" a label.
    return isChordLine(bracket[1])
      ? { kind: 'chords', text: raw }
      : { kind: 'label', text: bracket[1].trim() };
  }
  if (isChordLine(line)) return { kind: 'chords', text: raw };
  if (SECTION_LINE.test(line)) return { kind: 'label', text: line.replace(/\s*:$/, '') };

  const inline = readInlineChords(raw);
  if (inline) {
    // Chords with nothing sung under them ("[Am] [G] [F]") are a line of chords.
    if (inline.text.trim() === '') {
      return { kind: 'chords', text: inline.marks.map((mark) => mark.chord).join('  ') };
    }
    return { kind: 'lyrics', words: attachChords(inline.text, inline.marks) };
  }
  return { kind: 'text', text: raw };
}

// ---- Wrapping ---------------------------------------------------------------------------------

/**
 * Lines whose layout is the point (tablature, bar grids): wrapping them would scramble them, so
 * they are shown as typed even where everything else wraps.
 */
export function isFixedLayout(text: string): boolean {
  return /-{3,}|={3,}|_{3,}|\|.*\|/.test(text);
}

/**
 * For a view that wraps lines (BR-18.11): a line of chords directly above a line of words
 * becomes one line of words with the chords attached, each at the place it was typed over.
 * Everything else is returned as it is. The stored sheet is never changed by this.
 */
export function pairLines(lines: readonly SheetLine[]): SheetLine[] {
  const out: SheetLine[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] as SheetLine;
    const below = lines[i + 1];
    if (line.kind !== 'chords' || below?.kind !== 'text' || isFixedLayout(below.text)) {
      out.push(line);
      continue;
    }
    const starts = characterStarts(below.text);
    const marks: ChordMark[] = [];
    for (const token of line.text.matchAll(/\S+/g)) {
      // A column of the chord line is a visible character of the words below, not a code unit.
      const column = token.index;
      const at = starts ? (starts[column] ?? below.text.length + (column - starts.length)) : column;
      marks.push({ at, chord: token[0] });
    }
    // Chords typed further right than the words end: keep the distance with spaces.
    const reach = Math.min(Math.max(0, ...marks.map((mark) => mark.at)), 200);
    out.push({ kind: 'lyrics', words: attachChords(below.text.padEnd(reach), marks) });
    i += 1;
  }
  return out;
}
