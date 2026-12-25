'use client';

import { ArrowDown, ArrowUp, GripVertical, SlidersHorizontal } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ActionForm } from '@/components/forms/action-form';
import { TrailScope } from '@/components/layout/trail';
import { formatDuration } from '@/lib/music/duration';
import { formatKey } from '@/lib/music/key';
import { cn } from '@/lib/utils';
import { removeSetlistItemAction, reorderSetlistAction, updateSetlistItemAction } from '../actions';
import type { SetlistItemView } from '../service';
import { KEY_CHOICES } from './key-choices';
import { SetlistRowLinks, setlistRowLinks } from './setlist-row-links';
import { VoteStrip } from './vote-strip';

const dateFormat = (zone: string) =>
  new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: zone });

const iconButton =
  'flex size-11 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30 md:size-8';

interface Props {
  eventId: string;
  /** For the way back from a song opened here. */
  eventName: string;
  items: SetlistItemView[];
  timeZone: string;
  /** False for cancelled events: the order is frozen. */
  canReorder: boolean;
}

/**
 * The setlist (FR-07): reorder by dragging or with the up/down buttons (both keyboard and touch
 * friendly), edit key and notes, remove, links, and each member's vote on every row.
 */
export function SetlistView({ eventId, eventName, items, timeZone, canReorder }: Props) {
  const router = useRouter();
  const [order, setOrder] = useState(() => items.map((i) => i.id));
  const [message, setMessage] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const byId = new Map(items.map((i) => [i.id, i]));
  const rows = order.flatMap((id) => {
    const item = byId.get(id);
    return item ? [item] : [];
  });

  function commit(next: string[]) {
    const previous = order;
    setOrder(next);
    setMessage(null);
    startTransition(async () => {
      const result = await reorderSetlistAction({ eventId, orderedItemIds: next });
      if (!result.ok) {
        setOrder(previous);
        setMessage(
          result.error.code === 'CONFLICT' ? 'Setlist changed — refreshed.' : result.error.message,
        );
      }
      router.refresh();
    });
  }

  function move(id: string, delta: -1 | 1) {
    const from = order.indexOf(id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= order.length) return;
    const next = [...order];
    next.splice(to, 0, next.splice(from, 1)[0]!);
    commit(next);
  }

  function dropOn(targetId: string) {
    if (!dragging || dragging === targetId) return;
    const next = order.filter((id) => id !== dragging);
    next.splice(next.indexOf(targetId), 0, dragging);
    setDragging(null);
    commit(next);
  }

  // Opening a song from the setlist lets its page step through the setlist in this order.
  const trail = {
    name: eventName,
    href: `/events/${eventId}?mode=plan`,
    items: rows.map((item) => ({ href: `/songs/${item.song.id}`, label: item.song.title })),
  };

  if (rows.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
        No songs yet. Every song you add is a proposal the others can vote on.
      </p>
    );
  }

  return (
    <div>
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {message}
      </p>
      <TrailScope trail={trail}>
        <ol className="divide-y divide-border border-y border-border" aria-busy={pending}>
          {rows.map((item, index) => {
            const links = setlistRowLinks(eventId, item);
            const planned = item.status === 'planned';
            const open = editing === item.id;
            const panelId = `edit-${item.id}`;
            return (
              <li
                key={item.id}
                draggable={canReorder && !open}
                onDragStart={() => setDragging(item.id)}
                onDragEnd={() => setDragging(null)}
                onDragOver={(e) => canReorder && e.preventDefault()}
                onDrop={() => dropOn(item.id)}
                className={cn('py-3', dragging === item.id && 'opacity-40')}
              >
                <div className="flex items-start gap-3">
                  <span className="w-5 shrink-0 pt-0.5 text-right text-sm text-muted-foreground tabular-nums">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      <Link
                        href={`/songs/${item.song.id}`}
                        className="-my-2.5 inline-block py-2.5 font-medium underline-offset-4 hover:underline"
                      >
                        {item.song.title}
                      </Link>
                      {!planned && (
                        <span className="text-xs text-muted-foreground">
                          {item.status === 'played' ? 'Played' : 'Skipped'}
                        </span>
                      )}
                      {item.isUnplanned && (
                        <span className="text-xs text-muted-foreground">Not planned</span>
                      )}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {[
                        item.song.artist,
                        item.song.durationSeconds && formatDuration(item.song.durationSeconds),
                        item.playedBefore
                          ? `Played ${item.playedBefore.count}× before (last ${dateFormat(timeZone).format(item.playedBefore.lastPlayedAt)})`
                          : 'New to stage',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {item.planNotes && (
                      <p className="mt-1 text-sm whitespace-pre-wrap">{item.planNotes}</p>
                    )}
                  </div>
                  {item.plannedKey && (
                    <span
                      title={`Planned key: ${formatKey(item.plannedKey)}`}
                      className="mt-0.5 shrink-0 rounded-md border border-border px-1.5 py-0.5 text-xs font-medium tabular-nums"
                    >
                      <span className="sr-only">Key {formatKey(item.plannedKey)}</span>
                      <span aria-hidden>{item.plannedKey}</span>
                    </span>
                  )}
                </div>

                {/*
                One line on desktop: votes, member chips, links, controls. On a phone the vote
                buttons and the controls share the first line; chips and links take the second.
              */}
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 pl-8">
                  <VoteStrip itemId={item.id} songTitle={item.song.title} votes={item.votes} />
                  <span aria-hidden className="order-2 basis-full md:hidden" />
                  <SetlistRowLinks
                    links={links}
                    songTitle={item.song.title}
                    className="order-3 ml-auto"
                  />
                  <div
                    className={cn(
                      'order-1 ml-auto flex items-center gap-0.5 md:order-4',
                      links.length > 0 && 'md:ml-0',
                    )}
                  >
                    {canReorder && (
                      <>
                        <span
                          aria-hidden
                          title="Drag to reorder"
                          className="hidden size-8 cursor-grab items-center justify-center text-muted-foreground/60 md:flex"
                        >
                          <GripVertical className="size-4" />
                        </span>
                        <button
                          type="button"
                          onClick={() => move(item.id, -1)}
                          disabled={index === 0 || pending}
                          aria-label={`Move ${item.song.title} up`}
                          className={iconButton}
                        >
                          <ArrowUp aria-hidden className="size-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => move(item.id, 1)}
                          disabled={index === rows.length - 1 || pending}
                          aria-label={`Move ${item.song.title} down`}
                          className={iconButton}
                        >
                          <ArrowDown aria-hidden className="size-4" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditing(open ? null : item.id)}
                      aria-expanded={open}
                      aria-controls={panelId}
                      aria-label={`Key, notes and remove for ${item.song.title}`}
                      title="Key, notes and remove"
                      className={cn(iconButton, open && 'bg-muted text-foreground')}
                    >
                      <SlidersHorizontal aria-hidden className="size-4" />
                    </button>
                  </div>
                </div>

                {open && (
                  <div id={panelId} className="mt-2 ml-8 space-y-4 rounded-xl bg-muted/60 p-4">
                    <ActionForm
                      action={updateSetlistItemAction}
                      submitLabel="Save"
                      pendingLabel="Saving…"
                      size="sm"
                      hidden={{ id: item.id }}
                      fields={[
                        {
                          name: 'plannedKey',
                          label: 'Planned key',
                          type: 'select',
                          required: false,
                          defaultValue: item.plannedKey ?? '',
                          options: [
                            { value: '', label: 'No key' },
                            ...KEY_CHOICES.map((k) => ({ value: k, label: formatKey(k) })),
                          ],
                        },
                        {
                          name: 'planNotes',
                          label: 'Notes for this song',
                          type: 'textarea',
                          required: false,
                          defaultValue: item.planNotes ?? '',
                        },
                      ]}
                    />
                    <div className="border-t border-border pt-3">
                      {planned ? (
                        <ActionForm
                          inline
                          variant="danger"
                          action={removeSetlistItemAction}
                          hidden={{ id: item.id }}
                          submitLabel="Remove from setlist"
                          pendingLabel="Removing…"
                          confirm={{
                            message: `Remove ${item.song.title} and its votes?`,
                            label: 'Remove',
                          }}
                        />
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          This song was already played or skipped, so it stays as history.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </TrailScope>
    </div>
  );
}
