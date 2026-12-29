import { describe, expect, it } from 'vitest';
import type { ImportStatus, ImportVerdict } from './import';
import { IMPORT_LIMITS } from './import-file';
import {
  afterSave,
  applyVerdicts,
  canTick,
  countRows,
  editRow,
  filterRows,
  fitsInRequest,
  parseReview,
  putBack,
  removalNeedsCheck,
  rowsToCheck,
  rowsToSave,
  serializeReview,
  setTicked,
  startReview,
  statusOf,
  tickNewOnly,
  type ReviewRow,
} from './import-review';

const ID = '11111111-1111-4111-8111-111111111111';
const verdict = (
  row: number,
  status: ImportStatus,
  extra: Partial<ImportVerdict> = {},
): ImportVerdict => ({ row, status, errors: {}, matches: [], repeats: [], ...extra });
const match = (id: string) => ({
  id,
  title: 'X',
  artist: null,
  archived: false,
  reason: 'spelling' as const,
});
const ticks = (rows: ReviewRow[]) => rows.map((row) => row.ticked);

const list = () =>
  startReview(
    ['New', 'Maybe', 'Have', 'Bad'].map((title, n) => ({
      line: n + 2,
      values: { title },
      hints: [],
    })),
  );
const checked = () =>
  applyVerdicts(list(), [
    verdict(0, 'ready'),
    verdict(1, 'possible', { matches: [match(ID)] }),
    verdict(2, 'duplicate', { matches: [match(ID)] }),
    verdict(3, 'error', { errors: { title: 'no' } }),
  ]);

describe('what is ticked (BR-20.6)', () => {
  it('starts with nothing, then ticks new songs only', () => {
    expect(ticks(list())).toEqual([false, false, false, false]);
    expect(list().some(canTick)).toBe(false);
    expect(ticks(checked())).toEqual([true, false, false, false]);
  });

  it('select all takes duplicates along but never a song that needs fixing', () => {
    const all = setTicked(checked(), new Set([0, 1, 2, 3]), true);
    expect(ticks(all)).toEqual([true, true, true, false]);
    expect(ticks(tickNewOnly(all))).toEqual([true, false, false, false]);
    expect(ticks(setTicked(all, new Set([0]), false))).toEqual([false, true, true, false]);
  });

  it('keeps the member’s choice while a song is judged as before', () => {
    const mine = setTicked(setTicked(checked(), new Set([1]), true), new Set([0]), false);
    const again = applyVerdicts(mine, [
      verdict(0, 'ready'),
      verdict(1, 'possible', { matches: [match(ID)] }),
    ]);
    expect(ticks(again)).toEqual([false, true, false, false]);
  });

  it('starts over when it is judged differently or looks like another song', () => {
    const mine = setTicked(checked(), new Set([1, 2]), true);
    const again = applyVerdicts(mine, [
      verdict(0, 'duplicate'),
      verdict(1, 'possible', { matches: [match('22222222-2222-4222-8222-222222222222')] }),
      verdict(2, 'ready'),
      verdict(3, 'ready'),
    ]);
    // The last one was not chosen and nobody corrected it: it can be added now, but is not ticked.
    expect(ticks(again)).toEqual([false, false, true, false]);
  });
});

describe('ticks after a removal (BR-20.6, BR-20.8)', () => {
  const twice = () => {
    const rows = startReview([
      { line: 2, values: { title: 'Yesterday' }, hints: [] },
      { line: 3, values: { title: 'Yesterday' }, hints: [] },
    ]);
    const repeats = [{ row: 0, reason: 'same' as const }];
    return applyVerdicts(rows, [verdict(0, 'ready'), verdict(1, 'duplicate', { repeats })]);
  };

  it('never ticks a song the member did not choose', () => {
    const rest = twice().slice(1);
    expect(removalNeedsCheck(rest, new Set([0]))).toBe(true);
    const after = applyVerdicts(rest, [verdict(1, 'ready')]);
    expect([statusOf(after[0]!), after[0]?.ticked]).toEqual(['ready', false]);
  });

  it('keeps a deliberate tick when a look-alike goes away', () => {
    const rest = setTicked(twice(), new Set([1]), true).slice(1);
    expect(ticks(applyVerdicts(rest, [verdict(1, 'ready')]))).toEqual([true]);
  });

  it('needs no new check when nothing referred to the removed song', () => {
    expect(removalNeedsCheck(twice().slice(0, 1), new Set([1]))).toBe(false);
  });

  it('judges a corrected song as if it were new', () => {
    const fixed = editRow(checked(), 3, { title: 'Good' });
    expect(statusOf(fixed[3]!)).toBeNull();
    expect(ticks(applyVerdicts(fixed, [verdict(3, 'ready')]))[3]).toBe(true);
  });
});

describe('correcting and removing (BR-20.8)', () => {
  it('keeps a line that could not be read back until it is corrected', () => {
    const rows = startReview([{ line: 2, values: { title: 'A' }, hints: ['h'], problem: 'p' }]);
    expect(rowsToCheck(rows)).toEqual([]);
    expect(statusOf(rows[0]!)).toBe('error');
    expect(applyVerdicts(rows, [verdict(0, 'ready')])).toEqual(rows);
    const fixed = editRow(rows, 0, { title: ' B ', preferredKey: 'g', artist: '' });
    expect(fixed[0]).toMatchObject({ values: { title: 'B', preferredKey: 'G' }, hints: [] });
    expect(fixed[0]?.problem).toBeUndefined();
    expect(rowsToCheck(fixed)).toEqual([{ row: 0, values: { title: 'B', preferredKey: 'G' } }]);
  });

  it('counts, filters and puts removed rows back in their place', () => {
    const rows = setTicked(checked(), new Set([2]), true);
    expect(countRows(rows)).toEqual({
      all: 4,
      ready: 1,
      possible: 1,
      duplicate: 1,
      error: 1,
      ticked: 2,
      tickedLookAlikes: 1,
    });
    expect(filterRows(rows, 'all')).toHaveLength(4);
    const removed = filterRows(rows, 'possible');
    const rest = rows.filter((row) => !removed.includes(row));
    expect(putBack(rest, removed)).toEqual(rows);
  });
});

describe('saving (BR-20.7)', () => {
  it('sends the ticked songs with what the member was shown beside them', () => {
    const rows = applyVerdicts(checked(), [
      verdict(1, 'possible', { repeats: [{ row: 0, reason: 'same' }] }),
    ]);
    const sent = rowsToSave(setTicked(rows, new Set([1, 2, 3]), true));
    expect(sent).toEqual([
      { row: 0, values: { title: 'New' }, seen: [], repeatOk: false },
      { row: 1, values: { title: 'Maybe' }, seen: [], repeatOk: true },
      { row: 2, values: { title: 'Have' }, seen: [ID], repeatOk: false },
    ]);
  });

  it('then keeps only what was not added, and why', () => {
    const left = afterSave(setTicked(checked(), new Set([1]), true), {
      added: [{ row: 0 }],
      skipped: [verdict(1, 'duplicate')],
    });
    expect(left.map((row) => [row.id, statusOf(row), row.ticked])).toEqual([
      [1, 'duplicate', false],
      [2, 'duplicate', false],
      [3, 'error', false],
    ]);
  });

  it('knows when a request would be too large', () => {
    expect(fitsInRequest({ songs: ['a'] })).toBe(true);
    expect(fitsInRequest('क'.repeat(IMPORT_LIMITS.requestBytes / 3 + 1))).toBe(false);
  });
});

describe('keeping the list in the tab (BR-20.10)', () => {
  it('comes back with the member’s choices, to be checked again', () => {
    const rows = setTicked(checked(), new Set([0]), false);
    const kept = parseReview(serializeReview('me', { rows, notices: ['n'] }), 'me');
    expect(kept?.notices).toEqual(['n']);
    expect(kept?.rows.map((row) => row.values)).toEqual(rows.map((row) => row.values));
    // Judged as before: the song the member had unticked is not ticked again.
    const again = applyVerdicts(kept?.rows ?? [], [verdict(0, 'ready')]);
    expect(again[0]?.ticked).toBe(false);
    // Until then the rows say what they said before.
    expect(kept?.rows.map((row) => row.verdict)).toEqual(rows.map((row) => row.verdict));
  });

  it('takes nothing from a stored verdict that does not belong in one', () => {
    const odd = {
      status: 'possible',
      errors: 'x',
      matches: [{ id: '../../evil', reason: 'same' }, { id: ID, reason: 'nonsense' }, null],
      repeats: [{ row: 'x', reason: 'same' }],
    };
    const raw = JSON.stringify({
      version: 1,
      owner: 'me',
      rows: [{ id: 0, line: 1, values: { title: 'A' }, verdict: odd }],
    });
    expect(parseReview(raw, 'me')?.rows[0]?.verdict).toEqual(verdict(0, 'possible'));
  });

  it('ignores another member’s list and anything damaged', () => {
    const good = serializeReview('me', { rows: checked(), notices: [] });
    expect(parseReview(good, 'you')).toBeNull();
    const row = { id: 0, line: 1, values: {} };
    const wrap = (rows: unknown) => JSON.stringify({ version: 1, owner: 'me', rows });
    for (const bad of [
      null,
      '',
      '{',
      'null',
      '[]',
      JSON.stringify({ version: 2, owner: 'me', rows: [row] }),
      wrap('x'),
      wrap([]),
      wrap([null]),
      wrap([{ ...row, values: null }]),
      wrap([{ ...row, id: 'a' }]),
      wrap([{ ...row, id: -1 }]),
      wrap([row, row]),
      wrap(Array.from({ length: IMPORT_LIMITS.rows + 1 }, (_, id) => ({ ...row, id }))),
    ]) {
      expect(parseReview(bad, 'me')).toBeNull();
    }
    const odd = parseReview(
      wrap([{ ...row, values: { title: 5, artist: 'A', evil: 'x' }, verdict: { status: 'x' } }]),
      'me',
    );
    expect(odd?.rows[0]).toMatchObject({ values: { artist: 'A' }, verdict: null, ticked: false });
  });
});
