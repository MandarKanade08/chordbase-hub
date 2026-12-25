'use client';

import Link from 'next/link';
import { useActionState, useMemo, useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { INITIAL_FORM_STATE } from '@/lib/form-state';
import { COMMON_KEYS, formatKey } from '@/lib/music/key';
import { SHEET_MAX_LENGTH, chordProDetails, normalizeSheet, parseSheet } from '@/lib/music/sheet';
import { saveSongSheetAction } from '../actions';
import { SheetDetails, SheetLines } from './sheet-lines';

interface Props {
  songId: string;
  /** The stored sheet, or empty values for a new one. */
  initial: { body: string; key: string; capo: string; tempo: string; note: string };
  /** Whether a sheet exists already (then emptying the text removes it). */
  exists: boolean;
}

const CAPO_CHOICES = Array.from({ length: 12 }, (_, fret) => fret);

/**
 * The chord sheet editor (FR-18): the optional details on top, a plain text box, and the sheet as
 * the band will see it, updated while typing. Nothing is saved until "Save sheet".
 */
export function SheetEditor({ songId, initial, exists }: Props) {
  const [state, formAction, pending] = useActionState(saveSongSheetAction, INITIAL_FORM_STATE);
  const [values, setValues] = useState(initial);
  const set = (field: keyof typeof initial) => (value: string) =>
    setValues((prev) => ({ ...prev, [field]: value }));

  const lines = useMemo(() => parseSheet(values.body), [values.body]);
  const tempo = Number(values.tempo);
  const error = (field: string) => state.fieldErrors?.[field]?.[0];
  // Counted as it will be stored (tidied), which is what the server checks.
  const length = useMemo(() => normalizeSheet(values.body).length, [values.body]);
  const tooLong = length > SHEET_MAX_LENGTH;

  return (
    <form action={formAction} className="space-y-6">
      <input type="hidden" name="songId" value={songId} />

      <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <legend className="sr-only">Details shown above the sheet (all optional)</legend>
        <label className="space-y-1.5">
          <span className="block text-sm font-medium">Key</span>
          <select
            name="key"
            value={values.key}
            onChange={(e) => set('key')(e.target.value)}
            className="field"
          >
            <option value="">Not set</option>
            {/* A key outside the usual 24 (typed elsewhere) stays selectable. */}
            {values.key && !COMMON_KEYS.includes(values.key) && (
              <option value={values.key}>{formatKey(values.key)}</option>
            )}
            {COMMON_KEYS.map((key) => (
              <option key={key} value={key}>
                {formatKey(key)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5">
          <span className="block text-sm font-medium">Capo</span>
          <select
            name="capo"
            value={values.capo}
            onChange={(e) => set('capo')(e.target.value)}
            className="field"
          >
            {CAPO_CHOICES.map((fret) => (
              <option key={fret} value={fret === 0 ? '' : String(fret)}>
                {fret === 0 ? 'No capo' : `Fret ${fret}`}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5">
          <span className="block text-sm font-medium">Tempo (BPM)</span>
          <input
            name="tempo"
            type="number"
            inputMode="numeric"
            min={30}
            max={300}
            value={values.tempo}
            onChange={(e) => set('tempo')(e.target.value)}
            aria-invalid={error('tempo') ? true : undefined}
            className="field"
          />
        </label>
        <label className="col-span-2 space-y-1.5 sm:col-span-1">
          <span className="block text-sm font-medium">Note</span>
          <input
            name="note"
            maxLength={200}
            value={values.note}
            onChange={(e) => set('note')(e.target.value)}
            placeholder="Tuning, strumming, who starts"
            className="field"
          />
        </label>
        {(error('key') || error('capo') || error('tempo') || error('note')) && (
          <p role="alert" className="col-span-full text-sm text-danger">
            {error('key') ?? error('capo') ?? error('tempo') ?? error('note')}
          </p>
        )}
      </fieldset>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="sheet-body" className="block text-sm font-medium">
              Sheet
            </label>
            <span className={`text-xs ${tooLong ? 'text-danger' : 'text-muted-foreground'}`}>
              {length.toLocaleString('en')} / {SHEET_MAX_LENGTH.toLocaleString('en')}
            </span>
          </div>
          <textarea
            id="sheet-body"
            name="body"
            value={values.body}
            onChange={(e) => {
              const body = e.target.value;
              // A pasted ChordPro sheet may state its own key, capo and tempo: they fill the
              // fields above while those are still empty, and never replace what was chosen.
              const stated = chordProDetails(body);
              setValues((prev) => ({
                ...prev,
                body,
                key: prev.key || stated.key || '',
                capo: prev.capo || (stated.capo ? String(stated.capo) : ''),
                tempo: prev.tempo || (stated.tempo ? String(stated.tempo) : ''),
              }));
            }}
            rows={22}
            wrap="off"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            aria-describedby="sheet-help"
            aria-invalid={error('body') ? true : undefined}
            className="field h-auto min-h-80 py-2.5 font-mono text-sm leading-[1.45]"
          />
          {error('body') && (
            <p role="alert" className="text-sm text-danger">
              {error('body')}
            </p>
          )}
          <p id="sheet-help" className="text-xs text-muted-foreground">
            Type or paste it as you would write it down. <code># Name</code> starts a part (a song
            of a medley). <code>[Chorus]</code> or <code>Verse 2:</code> labels a section. A line
            with only chords, such as <code>Am G F E</code>, is shown stronger. Spaces are kept, so
            chords typed above words stay above them. A sheet in ChordPro, with the chords inside
            the words like <code>[Am]Hello [G]world</code>, can be pasted as it is.
          </p>
        </div>

        <section aria-labelledby="sheet-preview" className="min-w-0 space-y-3">
          <h2 id="sheet-preview" className="text-sm font-medium">
            How the band sees it
          </h2>
          <div className="min-h-40 space-y-4 rounded-xl border border-border p-4 text-base">
            <SheetDetails
              details={{
                key: values.key || null,
                capo: values.capo ? Number(values.capo) : null,
                tempo: Number.isFinite(tempo) && tempo > 0 ? tempo : null,
                note: values.note.trim() || null,
              }}
            />
            {lines.length > 0 ? (
              <SheetLines lines={lines} />
            ) : (
              <p className="text-sm text-muted-foreground">
                {length > 0
                  ? // Text that shows nothing, such as only "{key: G}": it is kept, not removed.
                    'Nothing of this text is shown: it only states things about the song, such as its key. Add the chords and words.'
                  : exists
                    ? 'The sheet is empty. Saving it like this removes the sheet from the song.'
                    : 'Nothing yet. Start typing on the left.'}
              </p>
            )}
          </div>
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || tooLong}>
          {pending ? 'Saving…' : exists && length === 0 ? 'Remove sheet' : 'Save sheet'}
        </Button>
        <Link href={`/songs/${songId}`} className={buttonVariants({ variant: 'ghost' })}>
          Cancel
        </Link>
        <div aria-live="polite">
          {state.error && !state.fieldErrors && (
            <p role="alert" className="text-sm text-danger">
              {state.error}
            </p>
          )}
        </div>
      </div>
    </form>
  );
}
