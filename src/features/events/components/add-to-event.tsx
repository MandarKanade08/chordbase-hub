'use client';

import { Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { SongSearchPanel } from '@/features/songs';
import type { DuplicateMatch } from '@/features/songs';
import { addSongToEventAction, addUnplannedPerformanceAction } from '../actions';

type NewSong = {
  title: string;
  artist?: string;
  genre?: string;
  /** Seconds, as the online result gave it. */
  duration?: number;
  externalSource?: string;
  externalId?: string;
  confirmNotDuplicate?: string;
};

/**
 * "Add song" on an event (FR-07, US-07.1): one button that opens the same unified search as the
 * Songbook. Choosing a song from the Songbook adds it; choosing an online result or typing one
 * creates it together with the setlist item. A likely duplicate asks first.
 * The panel stays open after an add, so several songs can go in one after another.
 */
export function AddToEvent({
  eventId,
  isAdmin,
  unplanned = false,
  defaultOpen = false,
}: {
  eventId: string;
  isAdmin: boolean;
  /** Record mode: the song was played without being planned, so it is added as played (FR-08). */
  unplanned?: boolean;
  /** Start with the search showing (an empty setlist has nothing else to do). */
  defaultOpen?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<{ song: NewSong; matches: DuplicateMatch[] } | null>(
    null,
  );
  const [manual, setManual] = useState<{ title: string; artist: string } | null>(null);

  const heading = unplanned ? 'Add a song that wasn’t planned' : 'Add a song';
  const addLabel = unplanned ? 'Add as played' : 'Add to setlist';

  async function submit(payload: { songId: string } | { newSong: NewSong }, label: string) {
    setBusy(true);
    setMessage(null);
    const result = await (unplanned ? addUnplannedPerformanceAction : addSongToEventAction)({
      eventId,
      ...payload,
    });
    setBusy(false);
    if (result.ok) {
      setDuplicates(null);
      setManual(null);
      setMessage(
        result.data.alreadyInSetlist
          ? `Added ${label} again: it was already in this setlist.`
          : `Added ${label}.`,
      );
      router.refresh();
      return;
    }
    const matches = (result.error.details as { matches?: DuplicateMatch[] } | undefined)?.matches;
    if (result.error.code === 'CONFLICT' && matches && 'newSong' in payload) {
      setDuplicates({ song: payload.newSong, matches });
      return;
    }
    setMessage(result.error.message);
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>
          <Plus aria-hidden className="size-4" />
          {unplanned ? 'Add a song that wasn’t planned' : 'Add song'}
        </Button>
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {message}
        </p>
      </div>
    );
  }

  return (
    <section aria-labelledby="add-song" className="space-y-4 rounded-xl border border-border p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="add-song" className="font-medium">
          {heading}
        </h2>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close add song"
          className="-my-2 -mr-2 flex size-11 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground md:size-9"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>

      <SongSearchPanel
        isAdmin={isAdmin}
        busy={busy}
        autoFocus={!defaultOpen}
        existingLabel={addLabel}
        onPickExisting={(song) => void submit({ songId: song.id }, song.title)}
        onPickCandidate={(c) =>
          void submit(
            {
              newSong: {
                title: c.title,
                artist: c.artist,
                genre: c.genre,
                duration: c.durationSeconds,
                externalSource: c.source,
                externalId: c.externalId,
              },
            },
            c.title,
          )
        }
        onManual={(typed) => setManual({ title: typed, artist: '' })}
      />

      {manual && (
        <form
          className="space-y-3 border-t border-border pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!manual.title.trim()) return;
            void submit(
              { newSong: { title: manual.title, artist: manual.artist || undefined } },
              manual.title,
            );
          }}
        >
          <p className="text-sm font-medium">Add a song by hand</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5 text-sm">
              <span className="font-medium">Title</span>
              <input
                value={manual.title}
                onChange={(e) => setManual({ ...manual, title: e.target.value })}
                required
                className="field"
              />
            </label>
            <label className="block space-y-1.5 text-sm">
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-medium">Artist</span>
                <span className="text-xs text-muted-foreground">Optional</span>
              </span>
              <input
                value={manual.artist}
                onChange={(e) => setManual({ ...manual, artist: e.target.value })}
                className="field"
              />
            </label>
          </div>
          <Button type="submit" disabled={busy}>
            {busy ? 'Adding…' : addLabel}
          </Button>
        </form>
      )}

      {duplicates && (
        <div role="alert" className="space-y-3 rounded-lg bg-muted p-4">
          <p className="text-sm font-medium">This looks like a song you already have.</p>
          <ul className="space-y-2 text-sm">
            {duplicates.matches.map((match) => (
              <li key={match.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  {match.title}
                  {match.artist ? ` — ${match.artist}` : ''}
                  {match.archived ? ' (archived)' : ''}
                </span>
                {match.archived ? (
                  <Link href={`/songs/${match.id}`} className="font-medium underline">
                    Open
                  </Link>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void submit({ songId: match.id }, match.title)}
                  >
                    Use existing
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() =>
              void submit(
                { newSong: { ...duplicates.song, confirmNotDuplicate: 'true' } },
                duplicates.song.title,
              )
            }
          >
            Add anyway (different version)
          </Button>
        </div>
      )}

      <p aria-live="polite" className="text-sm text-muted-foreground">
        {message}
      </p>
    </section>
  );
}
