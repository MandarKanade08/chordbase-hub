'use client';

import { Check, Copy, Download, FileUp } from 'lucide-react';
import { useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { decodeTextFile } from '@/lib/csv';
import {
  HEADING_LINE,
  IMPORT_COLUMNS,
  IMPORT_LIMITS,
  readSongList,
  TEMPLATE_FILE,
  TOO_LARGE_MESSAGE,
  type ReadListResult,
} from '../import-file';
import type { StoredReview } from '../import-review';

const subscribe = () => () => {};

const EXAMPLE = `Title,Artist,Preferred key,Tags,Length
Perfect,Ed Sheeran,G,slow; love,4:23
"Hello, Goodbye",The Beatles,C,,3:27
Kesariya`;

const GUESSED =
  'The file was not saved as UTF-8, so check accented and Hindi letters. If they are wrong, save it as “CSV UTF-8” and choose it again.';

type Failure = Extract<ReadListResult, { ok: false }>;

/** Bulk upload, step 1: paste a list or choose a file; below it, how a list looks (BR-20.1). */
export function BulkInput({
  headingRef,
  onRead,
  readKept,
  parseKept,
  onContinue,
  onDiscard,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  onRead: (result: Extract<ReadListResult, { ok: true }>, notices: string[]) => void;
  /** The list left in this tab, as stored. */
  readKept: () => string | null;
  parseKept: (raw: string | null) => StoredReview | null;
  onContinue: (kept: StoredReview) => void;
  onDiscard: () => void;
}) {
  const [text, setText] = useState('');
  /** The file the text came from, until the text is changed by hand. */
  const [file, setFile] = useState<{ name: string; guessed: boolean } | null>(null);
  const [failure, setFailure] = useState<(Pick<Failure, 'message'> & Partial<Failure>) | null>(
    null,
  );
  const [copied, setCopied] = useState(false);
  const [discarded, setDiscarded] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  // The tab's storage does not exist on the server: start without a kept list, then look.
  const raw = useSyncExternalStore(subscribe, readKept, () => null);
  const kept = useMemo(() => (discarded ? null : parseKept(raw)), [discarded, parseKept, raw]);

  function review(withoutHeadings: boolean) {
    const result = readSongList(text, { withoutHeadings });
    if (result.ok && kept) {
      // Reviewing this list would replace the other one.
      setFailure({
        message: `Your earlier list of ${kept.rows.length} song${kept.rows.length === 1 ? '' : 's'} is still open. Continue or discard it first (at the top of this page).`,
      });
    } else if (result.ok) {
      onRead(result, file?.guessed ? [GUESSED] : []);
    } else {
      setFailure(result);
      box.current?.focus();
    }
  }

  async function load(chosen: File) {
    setFailure(null);
    // Looked at before it is read: a film picked by mistake is not loaded into memory.
    if (chosen.size > IMPORT_LIMITS.bytes) {
      setFailure({ message: TOO_LARGE_MESSAGE });
      return;
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await chosen.arrayBuffer());
    } catch {
      setFailure({
        message: 'This file could not be read. Close it in other programs and choose it again.',
      });
      return;
    }
    const decoded = decodeTextFile(bytes);
    if (!decoded.ok) {
      setFailure({
        message:
          decoded.reason === 'spreadsheet'
            ? 'This is a spreadsheet file, not a CSV file. In Excel use “Save as” and choose “CSV UTF-8”, or copy the cells and paste them here.'
            : 'This is not a text file. Choose a CSV file, or paste your songs here.',
      });
      return;
    }
    if (decoded.text.trim() === '') {
      setFailure({ message: 'This file is empty.' });
      return;
    }
    setText(decoded.text);
    setFile({ name: chosen.name, guessed: decoded.guessed });
  }

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([TEMPLATE_FILE], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'songs-template.csv';
    link.click();
    // Not at once: some browsers start the download a moment later.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  async function copyHeadings() {
    try {
      await navigator.clipboard.writeText(HEADING_LINE);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the headings are in the table below and in the template.
    }
  }

  return (
    <div className="space-y-8">
      {kept && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg bg-muted px-4 py-3">
          <p className="text-sm">
            You were reviewing a list of {kept.rows.length} song{kept.rows.length === 1 ? '' : 's'}.
          </p>
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={() => onContinue(kept)}>
              Continue
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onDiscard();
                setDiscarded(true);
              }}
            >
              Discard
            </Button>
          </div>
        </div>
      )}

      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          review(false);
        }}
      >
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-sm font-medium outline-none"
          id="bulk-list-label"
        >
          Your songs
        </h2>
        <textarea
          ref={box}
          aria-labelledby="bulk-list-label"
          aria-describedby={failure ? 'bulk-error' : 'bulk-hint'}
          aria-invalid={failure ? true : undefined}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setFile(null);
            setFailure(null);
          }}
          rows={9}
          wrap="off"
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          placeholder="Paste your songs here"
          className="field overflow-auto py-2.5 font-mono text-sm"
        />
        {failure ? (
          <div id="bulk-error" role="alert" className="space-y-2">
            <p className="text-sm text-danger">{failure.message}</p>
            {(failure.reason === 'no_heading' || failure.reason === 'no_title') && (
              <div className="space-y-1">
                <Button type="button" variant="outline" size="sm" onClick={() => review(true)}>
                  My list has no headings
                </Button>
                <p className="text-xs text-muted-foreground">
                  The first value on each line is then the title, the second the artist, and so on
                  in the order of the table below.
                </p>
              </div>
            )}
          </div>
        ) : (
          <p id="bulk-hint" className="text-xs text-muted-foreground">
            {file
              ? `Loaded from ${file.name}. Nothing is sent until you review it.`
              : `Paste rows from Excel, Google Sheets or an AI chat, or choose a CSV file. Up to ${IMPORT_LIMITS.rows} songs.`}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={text.trim() === ''}>
            Review songs
          </Button>
          <Button type="button" variant="outline" onClick={() => picker.current?.click()}>
            <FileUp aria-hidden className="size-4" />
            Choose CSV file
          </Button>
          <input
            ref={picker}
            type="file"
            accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
            aria-label="CSV file"
            tabIndex={-1}
            className="hidden"
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              // Emptied, so that the same file can be chosen again after it was corrected.
              event.target.value = '';
              if (chosen) void load(chosen);
            }}
          />
        </div>
      </form>

      <section aria-labelledby="bulk-format" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 id="bulk-format" className="text-sm font-medium">
            How to write the list
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={downloadTemplate}>
              <Download aria-hidden className="size-4" />
              Download template
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => void copyHeadings()}>
              {copied ? (
                <Check aria-hidden className="size-4" />
              ) : (
                <Copy aria-hidden className="size-4" />
              )}
              <span aria-live="polite">{copied ? 'Copied' : 'Copy headings'}</span>
            </Button>
          </div>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>The first line names the columns. Each line after it is one song.</li>
          <li>
            Leave out any column you do not need, and leave a value empty if you do not know it.
          </li>
          <li>
            Put straight quotation marks around a value that has a comma in it:{' '}
            <code>&quot;Hello, Goodbye&quot;</code>
          </li>
          <li>In Excel, save as “CSV UTF-8”. The plain “CSV” loses Hindi letters.</li>
        </ul>
        <pre
          tabIndex={0}
          aria-label="Example of a list"
          className="overflow-x-auto rounded-lg bg-muted px-3 py-2.5 font-mono text-xs leading-relaxed"
        >
          {EXAMPLE}
        </pre>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th scope="col" className="py-2 pr-3 font-medium">
                Column
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                What to write
              </th>
              <th scope="col" className="py-2 font-medium max-sm:sr-only">
                Example
              </th>
            </tr>
          </thead>
          <tbody>
            {IMPORT_COLUMNS.map((column) => (
              <tr key={column.field} className="border-b border-border align-top">
                <th scope="row" className="py-2 pr-3 font-medium whitespace-nowrap">
                  {column.heading}
                </th>
                <td className="py-2 pr-3 text-muted-foreground">{column.help}</td>
                <td className="py-2 text-muted-foreground max-sm:sr-only">{column.example}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
