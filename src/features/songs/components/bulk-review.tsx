'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ImportValues } from '../import-file';
import {
  canTick,
  countRows,
  editRow,
  filterRows,
  putBack,
  removalNeedsCheck,
  setTicked,
  tickNewOnly,
  type ReviewFilter,
  type ReviewRow,
} from '../import-review';
import { BulkRow, STATUS } from './bulk-row';

export type CheckState =
  { kind: 'running' } | { kind: 'done' } | { kind: 'failed'; message: string };

const songs = (n: number) => `${n} song${n === 1 ? '' : 's'}`;

/** Bulk upload, step 2 (BR-20.4 to BR-20.8): what was found, what to add, and the button to add it. */
export function BulkReview({
  headingRef,
  rows,
  notices,
  check,
  saving,
  saveError,
  onTick,
  onChange,
  onRetry,
  onSave,
  onStartOver,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  rows: ReviewRow[];
  notices: string[];
  check: CheckState;
  saving: boolean;
  saveError: string | null;
  /** Only ticks changed. */
  onTick: (update: (rows: ReviewRow[]) => ReviewRow[]) => void;
  /** Songs changed, went or came back: they are to be checked again. */
  onChange: (rows: ReviewRow[], when?: 'now' | 'soon') => void;
  onRetry: () => void;
  onSave: () => void;
  onStartOver: () => void;
}) {
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [editing, setEditing] = useState<number | null>(null);
  const [removed, setRemoved] = useState<ReviewRow[]>([]);
  const [leaving, setLeaving] = useState(false);
  const selectAll = useRef<HTMLInputElement>(null);

  const counts = countRows(rows);
  const matching = new Set(filterRows(rows, filter).map((row) => row.id));
  // The song being edited stays in view whatever the filter, or what was typed would be lost.
  const shown = rows.filter((row) => matching.has(row.id) || row.id === editing);
  const choosable = shown.filter(canTick);
  const tickedShown = choosable.filter((row) => row.ticked).length;
  const allTicked = choosable.length > 0 && tickedShown === choosable.length;
  const someTicked = tickedShown > 0 && !allTicked;
  // How a row is named in the message of another one that repeats it.
  const names = useMemo(
    () => new Map(rows.map((row) => [row.id, `“${row.values.title ?? ''}” (line ${row.line})`])),
    [rows],
  );
  const waiting = check.kind !== 'done';

  useEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = someTicked;
  }, [someTicked]);

  // Where the keyboard goes when the button that was pressed is gone after this change.
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    if (!focusNext.current) return;
    document.getElementById(focusNext.current)?.focus();
    focusNext.current = null;
  });

  const toggle = useCallback(
    (id: number, ticked: boolean) => onTick((all) => setTicked(all, new Set([id]), ticked)),
    [onTick],
  );
  const closeEditor = useCallback(() => setEditing(null), []);

  function saveEdit(id: number, values: ImportValues) {
    setEditing(null);
    onChange(editRow(rows, id, values));
  }

  function remove(gone: ReviewRow[]) {
    const ids = new Set(gone.map((row) => row.id));
    const rest = rows.filter((row) => !ids.has(row.id));
    setRemoved((before) => [...before, ...gone]);
    if (editing !== null && ids.has(editing)) setEditing(null);
    if (waiting || removalNeedsCheck(rest, ids)) onChange(rest, 'soon');
    else onTick((all) => all.filter((row) => !ids.has(row.id)));
  }

  function removeOne(gone: ReviewRow) {
    const index = shown.findIndex((row) => row.id === gone.id);
    const neighbour = shown[index + 1] ?? shown[index - 1];
    focusNext.current = neighbour ? `bulk-remove-${neighbour.id}` : 'bulk-undo';
    remove([gone]);
  }

  const filters: { value: ReviewFilter; label: string; count: number }[] = [
    { value: 'all', label: 'All', count: counts.all },
    { value: 'ready', label: STATUS.ready.plural, count: counts.ready },
    { value: 'possible', label: STATUS.possible.plural, count: counts.possible },
    { value: 'duplicate', label: STATUS.duplicate.plural, count: counts.duplicate },
    { value: 'error', label: STATUS.error.plural, count: counts.error },
  ];

  return (
    <section aria-labelledby="bulk-review" className="space-y-4">
      <div className="space-y-1">
        <h2
          id="bulk-review"
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-semibold tracking-tight outline-none"
        >
          {songs(counts.all)} found
        </h2>
        <p className="text-sm text-muted-foreground">
          New songs are ticked. Nothing is added until you press the button at the bottom.
        </p>
      </div>

      {notices.length > 0 && (
        <ul className="space-y-1 rounded-lg bg-muted px-4 py-3 text-sm">
          {notices.map((notice) => (
            <li key={notice} className="break-words">
              {notice}
            </li>
          ))}
        </ul>
      )}

      {check.kind === 'failed' && (
        <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 basis-60 text-sm text-danger">
            The songs could not be checked. {check.message}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            Check again
          </Button>
        </div>
      )}

      <fieldset disabled={saving} className="min-w-0 space-y-3">
        <legend className="sr-only">Songs in your list</legend>
        <div
          role="group"
          aria-label="Show"
          className="flex gap-x-5 overflow-x-auto border-b border-border [scrollbar-width:none]"
        >
          {filters
            .filter((item) => item.value === 'all' || item.count > 0 || item.value === filter)
            .map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={filter === item.value}
                onClick={() => setFilter(item.value)}
                className={cn(
                  'inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 border-b-2 text-sm whitespace-nowrap transition-colors',
                  filter === item.value
                    ? 'border-foreground font-medium text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {item.label}
                <span className="text-xs tabular-nums">{item.count}</span>
              </button>
            ))}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <label className="mr-auto flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input
              ref={selectAll}
              type="checkbox"
              checked={allTicked}
              disabled={choosable.length === 0}
              onChange={() => {
                const ids = new Set(choosable.map((row) => row.id));
                onTick((all) => setTicked(all, ids, !allTicked));
              }}
              className="size-4 accent-foreground"
            />
            {filter === 'all' ? 'Select all' : 'Select all shown'}
          </label>
          {counts.possible + counts.duplicate > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onTick(tickNewOnly)}>
              Select all except duplicates
            </Button>
          )}
          {counts.duplicate > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                focusNext.current = 'bulk-undo';
                remove(filterRows(rows, 'duplicate'));
              }}
            >
              Remove duplicates from list
            </Button>
          )}
        </div>

        <div aria-live="polite">
          {removed.length > 0 && (
            <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
              Took {songs(removed.length)} out of this list. Your Songbook is unchanged.
              <Button
                id="bulk-undo"
                type="button"
                variant="ghost"
                size="sm"
                className="text-foreground underline underline-offset-4"
                onClick={() => {
                  focusNext.current = 'bulk-review';
                  setRemoved([]);
                  onChange(putBack(rows, removed), 'soon');
                }}
              >
                Put back
              </Button>
            </p>
          )}
        </div>

        {shown.length > 0 ? (
          <ul className="divide-y divide-border border-y border-border">
            {shown.map((row) => (
              <BulkRow
                key={row.id}
                row={row}
                names={names}
                editing={editing === row.id}
                editable={editing === null || editing === row.id}
                onToggle={toggle}
                onEdit={setEditing}
                onCancelEdit={closeEditor}
                onSaveEdit={saveEdit}
                onRemove={removeOne}
              />
            ))}
          </ul>
        ) : (
          <p className="border-y border-border py-6 text-center text-sm text-muted-foreground">
            {rows.length === 0 ? 'There are no songs left in this list.' : 'Nothing left here.'}
          </p>
        )}
      </fieldset>

      <div className="sticky bottom-[calc(3.8rem+env(safe-area-inset-bottom))] z-10 -mx-4 space-y-2 border-t border-border bg-background px-4 py-3 md:bottom-0 md:mx-0 md:px-0">
        {saveError && (
          <p role="alert" className="text-sm text-danger">
            {saveError}
          </p>
        )}
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {check.kind === 'running'
            ? 'Checking against your Songbook…'
            : check.kind === 'failed'
              ? 'Not checked yet.'
              : `${counts.ticked} of ${counts.all} selected.${
                  counts.tickedLookAlikes > 0
                    ? ` ${counts.tickedLookAlikes} of them may already be in your Songbook or twice in this list.`
                    : ''
                }${counts.error > 0 ? ` ${counts.error} need${counts.error === 1 ? 's' : ''} fixing first.` : ''}`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            disabled={saving || waiting || editing !== null || counts.ticked === 0}
            onClick={() => {
              setLeaving(false);
              onSave();
            }}
          >
            {saving ? 'Adding…' : counts.ticked === 0 ? 'Add songs' : `Add ${songs(counts.ticked)}`}
          </Button>
          {leaving && !saving ? (
            <span role="group" aria-label="Discard this list?" className="flex items-center gap-2">
              <span className="text-sm">Discard this list?</span>
              <Button type="button" variant="danger" size="sm" autoFocus onClick={onStartOver}>
                Discard
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setLeaving(false)}>
                Keep
              </Button>
            </span>
          ) : (
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => (rows.length === 0 ? onStartOver() : setLeaving(true))}
            >
              Start over
            </Button>
          )}
          {editing !== null && (
            <span className="text-xs text-muted-foreground">Finish the song you are editing.</span>
          )}
        </div>
      </div>
    </section>
  );
}
