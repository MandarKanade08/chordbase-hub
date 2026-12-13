/**
 * Text normalisation for search and duplicate detection (spec 04, "Normalisation").
 *
 * - `normalizeStored`: steps 1-3 and 5. Stored in `songs.normalized_*` and used for search, so
 *   "Live" in a title is still findable.
 * - `normalizeForMatch`: additionally drops bracketed qualifiers, trailing "- live/acoustic/..."
 *   and "feat." segments. Used only to decide whether two songs are likely duplicates.
 */

// Zero-width and similar invisible characters are removed first so they cannot defeat matching.
const INVISIBLE = /[​-‍⁠﻿]/g;
// Combining marks that follow a Latin letter (accents). Marks on other scripts (e.g. Devanagari
// vowel signs) are meaningful and kept.
const LATIN_ACCENTS = /([A-Za-z])\p{M}+/gu;
const APOSTROPHES = /['’‘ʼ`]/g;
const BRACKETED = /\([^)]*\)|\[[^\]]*\]/g;
const TRAILING_VERSION =
  /\s+-\s+(?:live|acoustic|unplugged|remaster(?:ed)?|remix|radio edit|demo|version|mono|stereo|single|album|\d{4}\b)[^-]*$/i;
const FEATURING = /\s+(?:feat\.?|ft\.?|featuring)\s.*$/i;

function base(input: string, stripQualifiers: boolean): string {
  let s = input.replace(INVISIBLE, '').normalize('NFD').replace(LATIN_ACCENTS, '$1');
  s = s.toLowerCase().replace(/&/g, ' and ');
  if (stripQualifiers) {
    s = s.replace(BRACKETED, ' ').replace(FEATURING, '').replace(TRAILING_VERSION, '');
  }
  s = s
    .replace(APOSTROPHES, '') // "don't" and "dont" are the same song
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s.replace(/^the\s+/, '').normalize('NFC');
}

export function normalizeStored(input: string): string {
  return base(input, false);
}

export function normalizeForMatch(input: string): string {
  return base(input, true);
}

/** Escape `%`, `_` and `\` so user text is matched literally inside LIKE / ILIKE patterns. */
export function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (c) => `\\${c}`);
}
