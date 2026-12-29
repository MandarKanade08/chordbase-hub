import { normalizeForMatch, normalizeStored } from '@/lib/text/normalize';

// Which songs of a list does the band already have? (FR-20, BR-20.5)
//
// Adding one song asks a yes/no question ("this looks like a song you have") by the rule of
// BR-03.1. A list needs more: what is surely there is left out for the member, and what only looks
// alike is shown for them to decide. So this looks wider than BR-03.1 (spelling, spacing, another
// artist, a film name after a dash) and says how sure it is. Everything BR-03.1 finds is found here.
//
// The band's titles are prepared once and looked up, so 500 songs against 2,000 stay fast.

/** From sure to unsure. `same` alone makes a duplicate; the others make a possible one. */
export const MATCH_REASONS = [
  'same',
  'version',
  'artist_missing',
  'spelling',
  'other_artist',
] as const;
export type MatchReason = (typeof MATCH_REASONS)[number];

export interface MatchableSong {
  title: string;
  artist?: string | null;
}

interface Prepared {
  /** The title without "(Live)" and the like. */
  core: string;
  /** The same without spaces: "Tumhi Ho" and "Tum Hi Ho". */
  compact: string;
  /**
   * The parts before and after a dash or colon, compact, when there is one: lists write
   * "Tum Hi Ho - Aashiqui 2" and "Ed Sheeran - Perfect".
   */
  parts: string[];
  /** The whole title, compact, "(Live)" included. */
  full: string;
  digits: string;
  artist: string;
  people: string[];
}

const compactOf = (text: string) => text.replaceAll(' ', '');

function prepare(song: MatchableSong): Prepared {
  // A title made only of things the normalisation drops ("!!!") is compared as typed.
  const core = normalizeForMatch(song.title) || song.title.trim().toLowerCase();
  const dash = /\s[-–—|]\s|:\s/.exec(song.title);
  const compact = compactOf(core);
  const parts = dash
    ? [song.title.slice(0, dash.index), song.title.slice(dash.index + dash[0].length)]
    : [];
  const artist = song.artist ?? '';
  return {
    core,
    compact,
    parts: parts
      .map((part) => compactOf(normalizeForMatch(part)))
      .filter((part) => part !== '' && part !== compact),
    full: compactOf(normalizeStored(song.title)) || compact,
    digits: compact.replace(/\P{N}/gu, ''),
    artist: compactOf(normalizeForMatch(artist)),
    people: artist
      .split(/,|&|\/|;|\+|\s(?:and|feat\.?|ft\.?|featuring|x|with)\s/i)
      .map((name) => compactOf(normalizeForMatch(name)))
      .filter(Boolean),
  };
}

/** Names in common, or no name to compare on one side. */
const mayBeSameArtist = (a: Prepared, b: Prepared) =>
  !a.artist || !b.artist || a.people.some((name) => b.people.includes(name));

/** How many wrong letters still look like the same title. Short titles differ by a letter easily. */
const allowedEdits = (length: number) => (length < 5 ? 0 : length < 10 ? 1 : 2);

/**
 * Can `a` be turned into `b` with at most `max` letters added, dropped or replaced? Equal letters
 * are always kept; at a difference the three ways to repair it are tried with one repair less. For
 * the two repairs allowed here that is a handful of passes and no memory, which matters: a full
 * list against a full Songbook asks a million times.
 */
export function withinEdits(a: string, b: string, max: number, i = 0, j = 0): boolean {
  while (i < a.length && j < b.length && a.charCodeAt(i) === b.charCodeAt(j)) {
    i += 1;
    j += 1;
  }
  const leftA = a.length - i;
  const leftB = b.length - j;
  if (Math.abs(leftA - leftB) > max) return false;
  if (leftA === 0 || leftB === 0) return true;
  if (max === 0) return false;
  return (
    withinEdits(a, b, max - 1, i + 1, j + 1) ||
    withinEdits(a, b, max - 1, i + 1, j) ||
    withinEdits(a, b, max - 1, i, j + 1)
  );
}

function compare(a: Prepared, b: Prepared): MatchReason | null {
  if (a.compact === b.compact) {
    if (a.artist === b.artist) {
      if (a.full === b.full) return a.core === b.core ? 'same' : 'spelling';
      return 'version';
    }
    if (!a.artist || !b.artist) return 'artist_missing';
    return 'other_artist';
  }
  if (!mayBeSameArtist(a, b)) return null;
  if (
    a.parts.includes(b.compact) ||
    b.parts.includes(a.compact) ||
    // The same name before the dash, something else after it.
    (a.parts[0] !== undefined && a.parts[0] === b.parts[0])
  ) {
    return 'version';
  }
  const edits = allowedEdits(Math.min(a.compact.length, b.compact.length));
  // "Song 1" and "Song 2" are one letter apart and two songs.
  if (edits > 0 && a.digits === b.digits && withinEdits(a.compact, b.compact, edits)) {
    return 'spelling';
  }
  return null;
}

export interface Match<T> {
  song: T;
  reason: MatchReason;
}

/** A growing set of songs that can be asked which of them look like a given one. */
export class SongMatcher<T extends MatchableSong> {
  private readonly byCompact = new Map<string, { song: T; prepared: Prepared }[]>();
  private readonly byPart = new Map<string, { song: T; prepared: Prepared }[]>();
  /** Distinct titles by length: only titles of about the same length can be misspellings. */
  private readonly byLength = new Map<number, string[]>();

  constructor(songs: Iterable<T> = []) {
    for (const song of songs) this.add(song);
  }

  add(song: T): void {
    const entry = { song, prepared: prepare(song) };
    const { compact, parts } = entry.prepared;
    const same = this.byCompact.get(compact);
    if (same) {
      same.push(entry);
    } else {
      this.byCompact.set(compact, [entry]);
      const titles = this.byLength.get(compact.length);
      if (titles) titles.push(compact);
      else this.byLength.set(compact.length, [compact]);
    }
    for (const part of parts) {
      const samePart = this.byPart.get(part);
      if (samePart) samePart.push(entry);
      else this.byPart.set(part, [entry]);
    }
  }

  /** Songs that look like this one, the surest first, then in the order they were added. */
  find(song: MatchableSong): Match<T>[] {
    const prepared = prepare(song);
    const candidates = new Set(this.byCompact.get(prepared.compact));
    for (const part of prepared.parts) {
      for (const entry of this.byCompact.get(part) ?? []) candidates.add(entry);
      for (const entry of this.byPart.get(part) ?? []) candidates.add(entry);
    }
    for (const entry of this.byPart.get(prepared.compact) ?? []) candidates.add(entry);
    const length = prepared.compact.length;
    const reach = allowedEdits(length);
    for (let other = length - reach; reach > 0 && other <= length + reach; other += 1) {
      const edits = allowedEdits(Math.min(length, other));
      for (const title of this.byLength.get(other) ?? []) {
        if (
          edits > 0 &&
          title !== prepared.compact &&
          withinEdits(prepared.compact, title, edits)
        ) {
          for (const entry of this.byCompact.get(title) ?? []) candidates.add(entry);
        }
      }
    }
    const found: Match<T>[] = [];
    for (const entry of candidates) {
      const reason = compare(prepared, entry.prepared);
      if (reason) found.push({ song: entry.song, reason });
    }
    // `sort` keeps the order of equals.
    return found.sort((a, b) => MATCH_REASONS.indexOf(a.reason) - MATCH_REASONS.indexOf(b.reason));
  }
}
