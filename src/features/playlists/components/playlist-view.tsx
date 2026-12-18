'use client';

import { ArrowDown, ArrowUp, SlidersHorizontal } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ActionForm } from '@/components/forms/action-form';
import { TrailScope } from '@/components/layout/trail';
import { SongLinks, songLinks } from '@/components/song-links';
import { formatKey } from '@/lib/music/key';
import { cn } from '@/lib/utils';
import {
  removePlaylistSongAction,
  reorderPlaylistAction,
  setPlaylistItemNoteAction,
} from '../actions';
import { playlistHref, playlistPlayHref } from '../play';
import type { PlaylistItemView } from '../service';

const iconButton =
  'flex size-11 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30 md:size-8';

interface Props {
  playlistId: string;
  items: PlaylistItemView[];
}

/**
 * The songs of one of the member's own playlists (FR-19): reorder with the up and down buttons,
 * keep a note per song, remove, and the same links as a setlist row. The page gives this
 * component a `key` made of the entry ids (whatever their order), so adding or removing a song
 * starts it afresh and a reorder does not.
 */
export function PlaylistView({ playlistId, items }: Props) {
  const router = useRouter();
  const [order, setOrder] = useState(() => items.map((i) => i.id));
  // Follow the server whenever it reports another order (a move made in another tab, a move that
  // was refused): the local order is only ever ahead of it while a move is on its way.
  const serverOrder = items.map((i) => i.id).join(',');
  const [seenOrder, setSeenOrder] = useState(serverOrder);
  if (seenOrder !== serverOrder) {
    setSeenOrder(serverOrder);
    setOrder(items.map((i) => i.id));
  }
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const byId = new Map(items.map((i) => [i.id, i]));
  const rows = order.flatMap((id) => {
    const item = byId.get(id);
    return item ? [item] : [];
  });

  function move(id: string, delta: -1 | 1) {
    // One move at a time. The buttons stay enabled meanwhile: a disabled button loses the
    // keyboard focus, and the next press of the same arrow would go nowhere.
    if (pending) return;
    const from = order.indexOf(id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= order.length) return;
    const previous = order;
    const next = [...order];
    next.splice(to, 0, next.splice(from, 1)[0]!);
    setOrder(next);
    setMessage(null);
    startTransition(async () => {
      const result = await reorderPlaylistAction({ playlistId, orderedItemIds: next });
      if (!result.ok) {
        setOrder(previous);
        setMessage(
          result.error.code === 'CONFLICT' ? 'Playlist changed — refreshed.' : result.error.message,
        );
      }
      router.refresh();
    });
  }

  // Opening a song from the playlist lets its page step through the playlist in this order.
  // The trail is kept in the browser tab and outlives a sign-out, so it never carries the
  // playlist's name: the next person to sign in on a shared computer would read it on the
  // song's page (BR-19.2).
  const trail = {
    name: 'Your playlist',
    href: playlistHref(playlistId),
    items: rows.map((item) => ({ href: `/songs/${item.song.id}`, label: item.song.title })),
  };

  return (
    <div>
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {message}
      </p>
      <TrailScope trail={trail}>
        <ol className="divide-y divide-border border-y border-border" aria-busy={pending}>
          {rows.map((item, index) => {
            const links = songLinks(item.song, {
              sheetHref: playlistPlayHref(playlistId, item.song.id),
            });
            const open = editing === item.id;
            const panelId = `edit-${item.id}`;
            return (
              <li key={item.id} className="py-3">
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
                      {item.song.archived && (
                        <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                          Archived
                        </span>
                      )}
                    </p>
                    {item.song.artist && (
                      <p className="text-sm text-muted-foreground">{item.song.artist}</p>
                    )}
                    {item.note && <p className="mt-1 text-sm whitespace-pre-wrap">{item.note}</p>}
                  </div>
                  {item.song.preferredKey && (
                    <span
                      title={`Preferred key: ${formatKey(item.song.preferredKey)}`}
                      className="mt-0.5 shrink-0 rounded-md border border-border px-1.5 py-0.5 text-xs font-medium tabular-nums"
                    >
                      <span className="sr-only">Key {formatKey(item.song.preferredKey)}</span>
                      <span aria-hidden>{item.song.preferredKey}</span>
                    </span>
                  )}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 pl-6">
                  <SongLinks links={links} songTitle={item.song.title} />
                  <div className="ml-auto flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => move(item.id, -1)}
                      disabled={index === 0}
                      aria-label={`Move ${item.song.title} up`}
                      className={iconButton}
                    >
                      <ArrowUp aria-hidden className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(item.id, 1)}
                      disabled={index === rows.length - 1}
                      aria-label={`Move ${item.song.title} down`}
                      className={iconButton}
                    >
                      <ArrowDown aria-hidden className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(open ? null : item.id)}
                      aria-expanded={open}
                      aria-controls={panelId}
                      aria-label={`Note and remove for ${item.song.title}`}
                      title="Note and remove"
                      className={cn(iconButton, open && 'bg-muted text-foreground')}
                    >
                      <SlidersHorizontal aria-hidden className="size-4" />
                    </button>
                  </div>
                </div>

                {open && (
                  <div id={panelId} className="mt-2 ml-8 space-y-4 rounded-xl bg-muted/60 p-4">
                    <ActionForm
                      action={setPlaylistItemNoteAction}
                      submitLabel="Save"
                      pendingLabel="Saving…"
                      size="sm"
                      hidden={{ id: item.id }}
                      fields={[
                        {
                          name: 'note',
                          label: 'Your note for this song',
                          required: false,
                          defaultValue: item.note ?? '',
                          placeholder: 'e.g. capo 2, start soft',
                          hint: 'Only you see it. Up to 200 characters.',
                        },
                      ]}
                    />
                    <div className="border-t border-border pt-3">
                      <ActionForm
                        inline
                        variant="outline"
                        action={removePlaylistSongAction}
                        hidden={{ id: item.id }}
                        submitLabel="Remove from playlist"
                        pendingLabel="Removing…"
                      />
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
