// Chord sheets (FR-18, ADR-0022): plain text, read line by line. No library and no markup
// language: what a member types or pastes is what the band sees, and the few rules below only
// decide how a line is shown. Pure functions, used by the editor preview and the play view alike.
//
//   # Dus Bahane          a heading: one part of a medley, or the song's name
//   [Chorus]  /  Verse 2: a label for a section
//   Am   G   F   E        a line made only of chords is shown stronger
//   anything else         words, shown as typed (spaces are kept, so chords above words line up)

export const SHEET_MAX_LENGTH = 20_000;

export type SheetLine =
  | { kind: 'heading'; text: string }
  | { kind: 'label'; text: string }
  | { kind: 'chords'; text: string }
  | { kind: 'text'; text: string }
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

// A chord as people write it: C, F#m, Bb, Am7, Cmaj7, Dsus4, G/B, C#m7b5, E7#9, A5, Bdim, F+.
const CHORD = new RegExp(
  '^[A-G](?:#|b)?' + // root
    '(?:maj|min|dim|aug|sus|add|m|M|\\+|°)?' + // quality
    '\\d{0,2}' + // 7, 9, 11, 13, 5, 6
    '(?:(?:maj|min|dim|aug|sus|add|no|b|#|\\+|-)\\d{0,2})*' + // sus4, add9, b5, #9 …
    '(?:/[A-G](?:#|b)?)?$', // slash bass
);

// Things that sit between chords on a chord line without being chords.
const FILLER = /^(?:\|{1,2}:?|:?\|{1,2}|[-–—%/.]+|x\d+|\d+x|N\.?C\.?|->|→)$/i;

/** `Am`, `F#m7`, `G/B`… but not a word. */
export function isChordToken(token: string): boolean {
  return CHORD.test(token);
}

/** `(Am)` -> `Am`. A loop, for the same reason as in `normalizeSheet`. */
function stripParentheses(token: string): string {
  let start = 0;
  while (token[start] === '(') start += 1;
  let end = token.length;
  while (end > start && token[end - 1] === ')') end -= 1;
  return token.slice(start, end);
}

/** A line that holds at least one chord and nothing that is not a chord or a bar/repeat mark. */
export function isChordLine(line: string): boolean {
  const tokens = line
    .trim()
    .split(/[\s,]+/)
    .map(stripParentheses)
    .filter(Boolean);
  if (tokens.length === 0) return false;
  let chords = 0;
  for (const token of tokens) {
    if (isChordToken(token)) chords += 1;
    else if (!FILLER.test(token)) return false;
  }
  return chords > 0;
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

/** Read a sheet into lines the views can style. Never throws; unknown input is just text. */
export function parseSheet(body: string): SheetLine[] {
  if (body.trim() === '') return [];
  return normalizeSheet(body)
    .split('\n')
    .map((raw): SheetLine => {
      const line = raw.trim();
      if (line === '') return { kind: 'blank' };

      const heading = /^#{1,3}\s+(.+)$/.exec(line);
      if (heading?.[1]) return { kind: 'heading', text: heading[1].trim() };

      const bracket = BRACKET_LINE.exec(line);
      if (bracket?.[1]) {
        // "[Am]" on its own is a chord, "[Chorus]" a label.
        return isChordLine(bracket[1])
          ? { kind: 'chords', text: raw }
          : { kind: 'label', text: bracket[1].trim() };
      }
      if (isChordLine(line)) return { kind: 'chords', text: raw };
      if (SECTION_LINE.test(line)) return { kind: 'label', text: line.replace(/\s*:$/, '') };
      return { kind: 'text', text: raw };
    });
}
