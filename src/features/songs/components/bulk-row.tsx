'use client';

import { Pencil, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { StatusDot, type Tone } from '@/components/ui/status-dot';
import type { ImportStatus, ImportVerdict } from '../import';
import { HEADING_OF, IMPORT_COLUMNS, IMPORT_FIELDS, type ImportValues } from '../import-file';
import type { MatchReason } from '../import-match';
import { canTick, statusOf, type ReviewRow } from '../import-review';

export const STATUS: Record<ImportStatus, { label: string; plural: string; tone: Tone }> = {
  ready: { label: 'New', plural: 'New', tone: 'ok' },
  possible: { label: 'Possible duplicate', plural: 'Possible duplicates', tone: 'warn' },
  duplicate: { label: 'Duplicate', plural: 'Duplicates', tone: 'neutral' },
  error: { label: 'Needs fixing', plural: 'Need fixing', tone: 'danger' },
};

const IN_SONGBOOK: Record<MatchReason, string> = {
  same: 'Already in your Songbook',
  version: 'Looks like another version of',
  artist_missing: 'Same title, one without an artist',
  spelling: 'Almost the same title',
  other_artist: 'Same title, another artist',
};
const IN_LIST: Record<MatchReason, string> = {
  same: 'The same song as',
  version: 'Looks like another version of',
  artist_missing: 'Same title as',
  spelling: 'Almost the same title as',
  other_artist: 'Same title, another artist, as',
};

const MATCHES_SHOWN = 2;

const LINK_FIELDS = [
  ['chordUrl', 'Chords'],
  ['lyricsUrl', 'Lyrics'],
  ['youtubeUrl', 'YouTube'],
  ['spotifyUrl', 'Spotify'],
] as const;

/** The song in one line: enough to see that every value landed in the right column. */
function summary(values: ImportValues): string {
  return [
    values.artist,
    values.preferredKey && `Key ${values.preferredKey}`,
    values.duration,
    values.genre,
    values.tags,
    LINK_FIELDS.filter(([field]) => values[field])
      .map(([, label]) => label)
      .join(', '),
    values.notes && `Notes: ${values.notes}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** One song of the list under review. */
export function BulkRow({
  row,
  names,
  editing,
  editable,
  onToggle,
  onEdit,
  onCancelEdit,
  onSaveEdit,
  onRemove,
}: {
  row: ReviewRow;
  /** Row number → how to name that row. */
  names: ReadonlyMap<number, string>;
  editing: boolean;
  /** Not while another song is being edited: its typing would be lost. */
  editable: boolean;
  onToggle: (id: number, ticked: boolean) => void;
  onEdit: (id: number) => void;
  onCancelEdit: () => void;
  onSaveEdit: (id: number, values: ImportValues) => void;
  onRemove: (row: ReviewRow) => void;
}) {
  const status = statusOf(row);
  const { values, verdict } = row;
  const name = values.title ?? `Line ${row.line}`;
  const details = summary(values);
  const editButton = `bulk-edit-${row.id}`;
  const wasEditing = useRef(false);

  // Back to where the member was when the editor closes.
  useEffect(() => {
    if (wasEditing.current && !editing) document.getElementById(editButton)?.focus();
    wasEditing.current = editing;
  }, [editing, editButton]);

  return (
    <li className="py-1.5">
      <div className="flex items-start gap-1">
        <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-3 py-2">
          <input
            type="checkbox"
            checked={row.ticked}
            disabled={!canTick(row)}
            onChange={(event) => onToggle(row.id, event.target.checked)}
            className="mt-1 size-4 shrink-0 accent-foreground"
          />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-3">
              <span className="min-w-0 font-medium break-words">
                {values.title ?? <span className="text-muted-foreground">No title</span>}
              </span>
              {status && <StatusDot tone={STATUS[status].tone}>{STATUS[status].label}</StatusDot>}
            </span>
            {details && (
              <span className="line-clamp-2 text-sm break-words text-muted-foreground">
                {details}
              </span>
            )}
          </span>
        </label>
        <Button
          id={editButton}
          type="button"
          variant="ghost"
          size="icon"
          aria-expanded={editing}
          aria-label={`Edit ${name}`}
          title={editable ? 'Edit' : 'Finish the song you are editing first'}
          disabled={!editable}
          onClick={() => (editing ? onCancelEdit() : onEdit(row.id))}
        >
          <Pencil aria-hidden className="size-4" />
        </Button>
        <Button
          id={`bulk-remove-${row.id}`}
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remove ${name} from this list`}
          title="Remove from this list"
          onClick={() => onRemove(row)}
        >
          <X aria-hidden className="size-4" />
        </Button>
      </div>

      <div className="space-y-1 pl-7 text-sm empty:hidden">
        {row.problem && (
          <p className="text-danger">
            Line {row.line}: {row.problem}
          </p>
        )}
        {verdict &&
          !row.problem &&
          IMPORT_FIELDS.filter((field) => verdict.errors[field]).map((field) => (
            <p key={field} className="break-words text-danger">
              {HEADING_OF[field]}
              {values[field] && field !== 'notes' ? ` “${shorten(values[field])}”` : ''}:{' '}
              {verdict.errors[field]}
            </p>
          ))}
        {verdict && !row.problem && <LookAlikes verdict={verdict} names={names} />}
        {row.hints.map((hint) => (
          <p key={hint} className="text-muted-foreground">
            {hint}
          </p>
        ))}
      </div>

      {editing && (
        <Editor
          row={row}
          onCancel={onCancelEdit}
          onSave={(changed) => onSaveEdit(row.id, changed)}
        />
      )}
    </li>
  );
}

const shorten = (text: string) => (text.length > 60 ? `${text.slice(0, 60)}…` : text);

function LookAlikes({
  verdict,
  names,
}: {
  verdict: ImportVerdict;
  names: ReadonlyMap<number, string>;
}) {
  const more = verdict.matches.length - MATCHES_SHOWN;
  const repeat = verdict.repeats[0];
  return (
    <>
      {verdict.matches.slice(0, MATCHES_SHOWN).map((match) => (
        <p key={match.id} className="break-words text-muted-foreground">
          {IN_SONGBOOK[match.reason]}: {/* In a new tab, so the review stays where it is. */}
          <a
            href={`/songs/${match.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-foreground underline underline-offset-4"
          >
            {match.title}
            {match.artist ? ` — ${match.artist}` : ''}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          {match.archived ? ' (archived; an admin can restore it)' : ''}
        </p>
      ))}
      {more > 0 && <p className="text-muted-foreground">and {more} more like it</p>}
      {repeat && (
        <p className="break-words text-muted-foreground">
          {IN_LIST[repeat.reason]} {names.get(repeat.row) ?? 'another one'} in this list
        </p>
      )}
    </>
  );
}

/** All values of a song, to correct them without going back to the file. */
function Editor({
  row,
  onCancel,
  onSave,
}: {
  row: ReviewRow;
  onCancel: () => void;
  onSave: (values: ImportValues) => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const errors = row.problem ? {} : (row.verdict?.errors ?? {});
  const firstError = IMPORT_FIELDS.find((field) => errors[field]) ?? 'title';

  useEffect(() => {
    form.current?.querySelector<HTMLElement>(`[name="${firstError}"]`)?.focus();
    // Only when the editor opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <form
      ref={form}
      aria-label={`Edit ${row.values.title ?? `line ${row.line}`}`}
      className="my-2 space-y-4 rounded-lg border border-border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const values: ImportValues = {};
        for (const field of IMPORT_FIELDS) {
          const value = data.get(field);
          if (typeof value === 'string') values[field] = value;
        }
        onSave(values);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {IMPORT_COLUMNS.map(({ field, heading, example }) => {
          const id = `bulk-${row.id}-${field}`;
          const error = errors[field];
          const common = {
            id,
            name: field,
            defaultValue: row.values[field] ?? '',
            'aria-invalid': error ? true : undefined,
            'aria-describedby': error ? `${id}-error` : undefined,
          } as const;
          return (
            <div
              key={field}
              className={field === 'notes' ? 'space-y-1.5 sm:col-span-2' : 'space-y-1.5'}
            >
              <label htmlFor={id} className="block text-sm font-medium">
                {heading}
              </label>
              {field === 'notes' ? (
                <textarea {...common} rows={2} className="field py-2.5" />
              ) : (
                <input
                  {...common}
                  type="text"
                  autoComplete="off"
                  required={field === 'title'}
                  placeholder={
                    field === 'preferredKey' || field === 'duration' ? example : undefined
                  }
                  className="field"
                />
              )}
              {error && (
                <p id={`${id}-error`} className="text-sm text-danger">
                  {error}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm">
          Save and check
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
