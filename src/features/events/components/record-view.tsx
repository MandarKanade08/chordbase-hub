'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { segmentClass, segmentGroupClass } from '@/components/forms/segmented-form';
import { TrailScope } from '@/components/layout/trail';
import { Button } from '@/components/ui/button';
import { INITIAL_FORM_STATE } from '@/lib/form-state';
import { formatKey } from '@/lib/music/key';
import { cn } from '@/lib/utils';
import { recordPerformanceAction } from '../actions';
import type { SetlistItemView } from '../service';
import { KEY_CHOICES } from './key-choices';
import { SetlistRowLinks, setlistRowLinks } from './setlist-row-links';

const STATUS_BUTTONS = [
  { value: 'planned', label: 'Planned' },
  { value: 'played', label: 'Played' },
  { value: 'skipped', label: 'Skipped' },
] as const;

/**
 * Record mode (FR-08): for every song choose Planned / Played / Skipped with one press. A played
 * song then shows the key it was played in (it starts as the planned one) and notes, which are
 * saved with "Save". Each row saves on its own and touches nothing else.
 */
export function RecordView({
  eventId,
  eventName,
  items,
}: {
  eventId: string;
  eventName: string;
  items: SetlistItemView[];
}) {
  if (items.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
        Nothing to record yet. Add the songs you played below.
      </p>
    );
  }
  return (
    <TrailScope
      trail={{
        name: eventName,
        href: `/events/${eventId}?mode=record`,
        items: items.map((item) => ({ href: `/songs/${item.song.id}`, label: item.song.title })),
      }}
    >
      <ol className="divide-y divide-border border-y border-border">
        {items.map((item, index) => (
          <RecordRow key={item.id} eventId={eventId} item={item} index={index} />
        ))}
      </ol>
    </TrailScope>
  );
}

function RecordRow({
  eventId,
  item,
  index,
}: {
  eventId: string;
  item: SetlistItemView;
  index: number;
}) {
  const [state, action, pending] = useActionState(recordPerformanceAction, INITIAL_FORM_STATE);
  const played = item.status === 'played';
  const recorded = item.status !== 'planned';
  const keyDefault = item.actualKey ?? item.plannedKey ?? '';
  return (
    <li className="py-3">
      {/* Remounting on saved values makes the fields show what was stored, not the reset defaults. */}
      <form key={`${item.status}|${item.actualKey}|${item.performanceNotes}`} action={action}>
        <input type="hidden" name="id" value={item.id} />
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 items-start gap-3">
            <span className="w-5 shrink-0 pt-0.5 text-right text-sm text-muted-foreground tabular-nums">
              {index + 1}
            </span>
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-x-2.5">
                <Link
                  href={`/songs/${item.song.id}`}
                  className="-my-2.5 inline-block py-2.5 font-medium underline-offset-4 hover:underline"
                >
                  {item.song.title}
                </Link>
                {item.isUnplanned && (
                  <span className="text-xs text-muted-foreground">Not planned</span>
                )}
              </p>
              <p className="text-sm text-muted-foreground">
                {[
                  item.song.artist,
                  item.plannedKey && `Planned in ${formatKey(item.plannedKey)}`,
                  item.actualKey && `Played in ${formatKey(item.actualKey)}`,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'No key planned'}
              </p>
            </div>
          </div>
          <div
            role="group"
            aria-label={`Result for ${item.song.title}`}
            className={cn(segmentGroupClass, 'ml-8', pending && 'opacity-60')}
          >
            {STATUS_BUTTONS.map((button) => (
              <button
                key={button.value}
                type="submit"
                name="status"
                value={button.value}
                disabled={pending}
                aria-pressed={item.status === button.value}
                className={segmentClass(item.status === button.value)}
              >
                {button.label}
              </button>
            ))}
          </div>
        </div>

        {/* What the band reads while playing: recording happens during the session (FR-08). */}
        <SetlistRowLinks
          links={setlistRowLinks(eventId, item, true)}
          songTitle={item.song.title}
          className="mt-1 ml-6"
        />

        {recorded && (
          <div className="mt-3 ml-8 flex flex-wrap items-end gap-2">
            {played && (
              <label className="w-36 space-y-1">
                <span className="block text-xs text-muted-foreground">Key played</span>
                <select name="actualKey" defaultValue={keyDefault} className="field">
                  <option value="">Same as planned</option>
                  {KEY_CHOICES.map((k) => (
                    <option key={k} value={k}>
                      {formatKey(k)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="min-w-40 flex-1 space-y-1">
              <span className="block text-xs text-muted-foreground">Notes</span>
              <textarea
                name="performanceNotes"
                rows={1}
                defaultValue={item.performanceNotes ?? ''}
                placeholder="How did it go?"
                className="field block py-2.5"
              />
            </label>
            <Button
              type="submit"
              name="status"
              value={item.status}
              variant="outline"
              disabled={pending}
            >
              Save
            </Button>
          </div>
        )}

        <p aria-live="polite" className="ml-8 text-sm text-muted-foreground *:mt-2 *:block">
          {state.error ? (
            <span role="alert" className="text-danger">
              {state.error}
            </span>
          ) : (
            state.notice && <span>{state.notice}</span>
          )}
        </p>
      </form>
    </li>
  );
}
