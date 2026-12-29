import { cleanValues, IMPORT_FIELDS, IMPORT_LIMITS } from './import-file';
import type { ImportValues, ReadSong } from './import-file';
import type { ImportStatus, ImportVerdict } from './import';
import { MATCH_REASONS, type MatchReason } from './import-match';

// Bulk upload, step 2 (FR-20): the state of the review screen as plain functions, so that every
// rule about what is ticked, kept or sent can be tested without a browser.

export interface ReviewRow extends ReadSong {
  /** The row's own number while it is on the screen; never reused. */
  id: number;
  ticked: boolean;
  /** What the server said about it; `null` until it has, or while the row cannot be sent. */
  verdict: ImportVerdict | null;
}

export type ReviewFilter = 'all' | ImportStatus;

/** `null` = not checked yet. */
export function statusOf(row: ReviewRow): ImportStatus | null {
  if (row.problem) return 'error';
  return row.verdict?.status ?? null;
}

export const canTick = (row: ReviewRow) => {
  const status = statusOf(row);
  return status !== null && status !== 'error';
};

export function startReview(songs: readonly ReadSong[]): ReviewRow[] {
  return songs.map((song, id) => ({ ...song, id, ticked: false, verdict: null }));
}

/** The songs to have checked: a line that could not be read safely waits for its correction. */
export function rowsToCheck(rows: readonly ReviewRow[]) {
  return rows.filter((row) => !row.problem).map((row) => ({ row: row.id, values: row.values }));
}

/** From good to bad. */
const SEVERITY: Record<ImportStatus, number> = { ready: 0, possible: 1, duplicate: 2, error: 3 };

/** Is the song judged worse than before, or by a look-alike that the member has not been shown? */
function isWorse(before: ImportVerdict, now: ImportVerdict): boolean {
  const songs = new Set(before.matches.map((match) => match.id));
  const rows = new Set(before.repeats.map((repeat) => repeat.row));
  return (
    SEVERITY[now.status] > SEVERITY[before.status] ||
    now.matches.some(({ id }) => !songs.has(id)) ||
    now.repeats.some(({ row }) => !rows.has(row))
  );
}

/**
 * Take in the server's answer. The first time a song is judged, and after it was corrected, it is
 * ticked when it is new. Later answers (after a removal, say) never tick a song: not choosing it
 * was the member's decision. They untick one that is judged worse than before or has a look-alike the
 * member has not seen, and leave every other choice alone.
 */
export function applyVerdicts(
  rows: readonly ReviewRow[],
  verdicts: readonly ImportVerdict[],
): ReviewRow[] {
  const byRow = new Map(verdicts.map((verdict) => [verdict.row, verdict]));
  return rows.map((row) => {
    const verdict = byRow.get(row.id);
    if (!verdict || row.problem) return row;
    const ticked =
      row.verdict === null
        ? verdict.status === 'ready'
        : row.ticked && !isWorse(row.verdict, verdict);
    return { ...row, verdict, ticked };
  });
}

/** Replace a row's values with corrected ones. The row is then to be judged as if it were new. */
export function editRow(rows: readonly ReviewRow[], id: number, values: ImportValues): ReviewRow[] {
  return rows.map((row) => {
    if (row.id !== id) return row;
    const cleaned = cleanValues(values);
    return {
      ...row,
      values: cleaned.values,
      hints: cleaned.hints,
      problem: undefined,
      verdict: null,
      ticked: false,
    };
  });
}

export function setTicked(
  rows: readonly ReviewRow[],
  ids: ReadonlySet<number>,
  ticked: boolean,
): ReviewRow[] {
  return rows.map((row) =>
    ids.has(row.id) && canTick(row) && row.ticked !== ticked ? { ...row, ticked } : row,
  );
}

/** "Select all except duplicates": exactly the new songs. */
export function tickNewOnly(rows: readonly ReviewRow[]): ReviewRow[] {
  return rows.map((row) => {
    const ticked = statusOf(row) === 'ready';
    return row.ticked === ticked ? row : { ...row, ticked };
  });
}

/** Rows shown under a filter. */
export const filterRows = (rows: readonly ReviewRow[], filter: ReviewFilter) =>
  filter === 'all' ? [...rows] : rows.filter((row) => statusOf(row) === filter);

export function countRows(rows: readonly ReviewRow[]) {
  const counts = { all: rows.length, ready: 0, possible: 0, duplicate: 0, error: 0 };
  let ticked = 0;
  let tickedLookAlikes = 0;
  for (const row of rows) {
    const status = statusOf(row);
    if (status) counts[status] += 1;
    if (row.ticked) {
      ticked += 1;
      if (status !== 'ready') tickedLookAlikes += 1;
    }
  }
  return { ...counts, ticked, tickedLookAlikes };
}

/**
 * Do the rows that stay have to be checked again when these go? Only when one of them was called a
 * repeat of a row that is gone; the Songbook has not changed.
 */
export const removalNeedsCheck = (rest: readonly ReviewRow[], gone: ReadonlySet<number>) =>
  rest.some((row) => row.verdict?.repeats.some((repeat) => gone.has(repeat.row)));

/** Put removed rows back where they were. */
export const putBack = (rows: readonly ReviewRow[], removed: readonly ReviewRow[]) =>
  [...rows, ...removed].sort((a, b) => a.id - b.id);

/**
 * The chosen songs as they are sent. With each goes what the member was shown beside it, so the
 * server can tell a deliberate second version from a song that appeared in the meantime.
 */
export function rowsToSave(rows: readonly ReviewRow[]) {
  return rows
    .filter((row) => row.ticked && canTick(row))
    .map((row) => ({
      row: row.id,
      values: row.values,
      seen: row.verdict?.matches.map((match) => match.id) ?? [],
      repeatOk: (row.verdict?.repeats.length ?? 0) > 0,
    }));
}

/** After saving: what was added leaves the list; what was refused shows why, not ticked. */
export function afterSave(
  rows: readonly ReviewRow[],
  result: { added: readonly { row: number }[]; skipped: readonly ImportVerdict[] },
): ReviewRow[] {
  const added = new Set(result.added.map(({ row }) => row));
  const skipped = new Map(result.skipped.map((verdict) => [verdict.row, verdict]));
  return rows
    .filter((row) => !added.has(row.id))
    .map((row) => {
      const verdict = skipped.get(row.id);
      return verdict ? { ...row, verdict, ticked: false } : row;
    });
}

/** Does a request with these songs fit in what the server accepts? */
export const fitsInRequest = (songs: unknown) =>
  new TextEncoder().encode(JSON.stringify(songs)).length <= IMPORT_LIMITS.requestBytes;

// ---- Keeping the list while the member looks elsewhere ------------------------------------------

/** What is kept in the browser tab, so that leaving the page does not lose the review. */
export interface StoredReview {
  rows: ReviewRow[];
  notices: string[];
}

export function serializeReview(owner: string, review: StoredReview): string {
  return JSON.stringify({ version: 1, owner, ...review });
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const textsOf = (value: unknown) =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

/**
 * Read a kept list. Its verdicts are shown only until the server has judged the songs again, because
 * the Songbook may have changed. A list of another member (a shared computer), of
 * another version of the app or a damaged one is ignored.
 */
export function parseReview(raw: string | null, owner: string): StoredReview | null {
  if (!raw) return null;
  let stored: unknown;
  try {
    stored = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(stored) || stored.version !== 1 || stored.owner !== owner) return null;
  if (!Array.isArray(stored.rows) || stored.rows.length > IMPORT_LIMITS.rows) return null;
  const rows: ReviewRow[] = [];
  const ids = new Set<number>();
  for (const item of stored.rows as unknown[]) {
    if (!isRecord(item) || !isRecord(item.values)) return null;
    if (!Number.isInteger(item.id) || !Number.isInteger(item.line)) return null;
    const id = item.id as number;
    if (id < 0 || ids.has(id)) return null;
    ids.add(id);
    const values: ImportValues = {};
    for (const field of IMPORT_FIELDS) {
      const value = item.values[field];
      if (typeof value === 'string') values[field] = value;
    }
    rows.push({
      id,
      line: item.line as number,
      values,
      problem: typeof item.problem === 'string' ? item.problem : undefined,
      hints: textsOf(item.hints),
      ticked: item.ticked === true,
      verdict: storedVerdict(id, item.verdict),
    });
  }
  return rows.length > 0 ? { rows, notices: textsOf(stored.notices) } : null;
}

const STATUSES: readonly unknown[] = ['ready', 'possible', 'duplicate', 'error'];
const REASONS: readonly unknown[] = MATCH_REASONS;
const SONG_ID = /^[0-9a-f-]{36}$/i;

/** A stored verdict, taken apart and put together again: storage can hold anything. */
function storedVerdict(row: number, value: unknown): ImportVerdict | null {
  if (!isRecord(value) || !STATUSES.includes(value.status)) return null;
  const list = (items: unknown) =>
    (Array.isArray(items) ? items.filter(isRecord) : []).filter((i) => REASONS.includes(i.reason));
  const errors: ImportVerdict['errors'] = {};
  for (const field of IMPORT_FIELDS) {
    const error = isRecord(value.errors) ? value.errors[field] : undefined;
    if (typeof error === 'string') errors[field] = error;
  }
  return {
    row,
    status: value.status as ImportStatus,
    errors,
    matches: list(value.matches)
      .filter((match) => typeof match.id === 'string' && SONG_ID.test(match.id))
      .map((match) => ({
        id: match.id as string,
        title: String(match.title),
        artist: typeof match.artist === 'string' ? match.artist : null,
        archived: match.archived === true,
        reason: match.reason as MatchReason,
      })),
    repeats: list(value.repeats)
      .filter((repeat) => Number.isInteger(repeat.row))
      .map((repeat) => ({ row: repeat.row as number, reason: repeat.reason as MatchReason })),
  };
}
