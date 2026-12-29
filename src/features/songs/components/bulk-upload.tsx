'use client';

import { buttonVariants, Button } from '@/components/ui/button';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { checkImportAction, importSongsAction } from '../actions';
import { TOO_LARGE_MESSAGE, type ReadListResult } from '../import-file';
import {
  afterSave,
  applyVerdicts,
  fitsInRequest,
  parseReview,
  rowsToCheck,
  rowsToSave,
  serializeReview,
  startReview,
  type ReviewRow,
} from '../import-review';
import { BulkInput } from './bulk-input';
import { BulkReview, type CheckState } from './bulk-review';

const KEY = 'chordbase.bulk-upload';
const SAVE_DELAY_MS = 300;
/** Several songs taken out one after the other are followed by one check. */
const CHECK_DELAY_MS = 500;
const NO_ANSWER =
  'The site did not answer. Check your connection; if you were signed out, sign in again and come back to this page. Your list is kept in this tab.';

type Stage =
  { name: 'input' } | { name: 'review' } | { name: 'done'; added: number; refused: number };

function store(value: string | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(KEY);
    else window.sessionStorage.setItem(KEY, value);
  } catch {
    // Storage blocked or full: the review works, it is only not kept when the page is left.
  }
}

/**
 * Bulk upload (FR-20): paste or choose a list, review it, add what is ticked. The list lives in
 * this browser tab until then. The server is asked twice: what it thinks of every song, and to
 * add the chosen ones, which it checks again.
 */
export function BulkUpload({ memberId }: { memberId: string }) {
  const [stage, setStage] = useState<Stage>({ name: 'input' });
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [notices, setNotices] = useState<string[]>([]);
  const [check, setCheck] = useState<CheckState>({ kind: 'done' });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** "Upload another list" was pressed while songs are left. */
  const [discarding, setDiscarding] = useState(false);
  /** Only the answer to the newest question counts. */
  const question = useRef(0);
  /** Set at once, unlike state: two quick presses must not send the songs twice. */
  const busy = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const runCheck = useCallback(async (list: ReviewRow[]) => {
    const mine = (question.current += 1);
    const songs = rowsToCheck(list);
    if (songs.length === 0) {
      setCheck({ kind: 'done' });
      return;
    }
    if (!fitsInRequest({ songs })) {
      setCheck({ kind: 'failed', message: TOO_LARGE_MESSAGE });
      return;
    }
    setCheck({ kind: 'running' });
    try {
      const result = await checkImportAction({ songs });
      if (question.current !== mine) return;
      if (result.ok) {
        setRows((current) => applyVerdicts(current, result.data));
        setCheck({ kind: 'done' });
      } else {
        setCheck({ kind: 'failed', message: result.error.message });
      }
    } catch {
      if (question.current === mine) setCheck({ kind: 'failed', message: NO_ANSWER });
    }
  }, []);

  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(waiting.current), []);

  /** Show changed rows and have them checked again: at once, or when no more changes follow. */
  const changeRows = useCallback(
    (next: ReviewRow[], when: 'now' | 'soon' = 'now') => {
      setRows(next);
      clearTimeout(waiting.current);
      question.current += 1; // Whatever is on its way was asked about the rows as they were.
      if (when === 'now') {
        void runCheck(next);
        return;
      }
      setCheck({ kind: 'running' });
      waiting.current = setTimeout(() => void runCheck(next), CHECK_DELAY_MS);
    },
    [runCheck],
  );

  function open(list: ReviewRow[], messages: string[]) {
    setNotices(messages);
    setSaveError(null);
    setStage({ name: 'review' });
    changeRows(list);
  }

  function read(result: Extract<ReadListResult, { ok: true }>, extra: string[]) {
    const ignored =
      result.ignored.length > 0
        ? [`Not used, because a song has no place for it: ${result.ignored.join(', ')}.`]
        : [];
    open(startReview(result.songs), [...extra, ...result.notices, ...ignored]);
  }

  function startOver() {
    clearTimeout(waiting.current);
    question.current += 1; // An answer still on its way is for a list that is gone.
    setDiscarding(false);
    store(null);
    setRows([]);
    setNotices([]);
    setSaveError(null);
    setCheck({ kind: 'done' });
    setStage({ name: 'input' });
  }

  async function save() {
    if (busy.current) return;
    const songs = rowsToSave(rows);
    if (songs.length === 0) return;
    if (!fitsInRequest({ songs })) {
      setSaveError(TOO_LARGE_MESSAGE);
      return;
    }
    busy.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      const result = await importSongsAction({ songs });
      if (result.ok) {
        const left = afterSave(rows, result.data);
        setRows(left);
        setNotices([]);
        store(left.length > 0 ? serializeReview(memberId, { rows: left, notices: [] }) : null);
        setStage({
          name: 'done',
          added: result.data.added.length,
          refused: result.data.skipped.length,
        });
      } else {
        setSaveError(result.error.message);
      }
    } catch {
      // The answer was lost, not necessarily the request. Checking again settles it: songs that
      // were added after all now show as duplicates and are no longer ticked.
      setSaveError(
        'It is not certain whether the songs were added, so the list is checked again. Those that were added show as duplicates.',
      );
      void runCheck(rows);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  // Keep the list in the tab while it is under review, a moment after the last change.
  const reviewing = stage.name === 'review';
  useEffect(() => {
    if (!reviewing) return;
    const timer = setTimeout(
      () => store(rows.length > 0 ? serializeReview(memberId, { rows, notices }) : null),
      SAVE_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [reviewing, rows, notices, memberId]);

  // Closing the tab does lose it: the browser asks first.
  const unsaved = stage.name !== 'input' && rows.length > 0;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  // A new step starts at its top, for the eye and for a screen reader.
  const stageName = stage.name;
  const firstStage = useRef(true);
  useEffect(() => {
    if (firstStage.current) {
      firstStage.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [stageName]);

  if (stage.name === 'input') {
    return (
      <BulkInput
        headingRef={heading}
        onRead={read}
        readKept={() => {
          try {
            return window.sessionStorage.getItem(KEY);
          } catch {
            return null;
          }
        }}
        parseKept={(raw) => parseReview(raw, memberId)}
        onContinue={(kept) => open(kept.rows, kept.notices)}
        onDiscard={() => store(null)}
      />
    );
  }

  if (stage.name === 'done') {
    const { added, refused } = stage;
    return (
      <section aria-labelledby="bulk-done" className="space-y-5">
        <div className="space-y-1">
          <h2
            id="bulk-done"
            ref={heading}
            tabIndex={-1}
            className="text-lg font-semibold tracking-tight outline-none"
          >
            {added === 0
              ? 'No songs were added'
              : `${added} song${added === 1 ? '' : 's'} added to the Songbook`}
          </h2>
          {refused > 0 && (
            <p className="text-sm">
              {refused === 1 ? '1 song was' : `${refused} songs were`} left out, because the
              Songbook changed while you were reviewing. Look at {refused === 1 ? 'it' : 'them'}{' '}
              again below.
            </p>
          )}
          {rows.length > refused && (
            <p className="text-sm text-muted-foreground">
              {rows.length - refused === 1
                ? '1 song you did not tick is still in your list.'
                : `${rows.length - refused} songs you did not tick are still in your list.`}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/songs" className={buttonVariants()}>
            Open Songbook
          </Link>
          {rows.length > 0 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setDiscarding(false);
                open(rows, []);
              }}
            >
              Review the {rows.length === 1 ? 'one' : rows.length} not added
            </Button>
          )}
          {discarding ? (
            <span
              role="group"
              aria-label="Discard the songs that are left?"
              className="flex flex-wrap items-center gap-2"
            >
              <span className="text-sm">
                Discard the {rows.length === 1 ? 'song that is' : `${rows.length} songs that are`}{' '}
                left?
              </span>
              <Button type="button" variant="danger" size="sm" autoFocus onClick={startOver}>
                Discard
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setDiscarding(false)}>
                Keep
              </Button>
            </span>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={() => (rows.length > 0 ? setDiscarding(true) : startOver())}
            >
              Upload another list
            </Button>
          )}
        </div>
      </section>
    );
  }

  return (
    <BulkReview
      headingRef={heading}
      rows={rows}
      notices={notices}
      check={check}
      saving={saving}
      saveError={saveError}
      onTick={setRows}
      onChange={changeRows}
      onRetry={() => void runCheck(rows)}
      onSave={() => void save()}
      onStartOver={startOver}
    />
  );
}
