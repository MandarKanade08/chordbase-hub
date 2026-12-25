'use client';

import { ClipboardPaste } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ActionForm } from '@/components/forms/action-form';
import { Button } from '@/components/ui/button';
import { CHORD_SEARCH, parseChordLink } from '@/lib/music/chords';
import { createSongAction } from '../actions';
import { songFields } from './song-fields';
import { SongSearchPanel, type PickedCandidate } from './song-search-panel';

interface Draft {
  /** Changes with every pick so the form restarts with the new values. */
  key: number;
  title: string;
  artist?: string;
  genre?: string;
  /** Length in seconds, from an online result. */
  durationSeconds?: number;
  chordUrl?: string;
  source?: string;
  externalId?: string;
  /** Where the draft came from, for the line above the form. */
  from: 'online' | 'link' | 'manual';
}

const INTRO: Record<Draft['from'], string> = {
  online: 'Prefilled from an online result. Check it before adding.',
  link: 'The name and artist were read from the link you pasted. Correct them if needed, then add.',
  manual: 'Only the title is needed. Nothing is saved until you add it.',
};

/**
 * The add-song screen (BR-03.7, BR-03.10, FR-14): paste a chords link, or search, then review and
 * confirm in the form. Either way only prefills the form; nothing is saved until "Add song".
 */
export function AddSongFlow({ isAdmin }: { isAdmin: boolean }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const review = useRef<HTMLElement>(null);

  // The review form opens below the search box: bring it into view when a pasted link filled it.
  const fromLink = draft?.from === 'link' ? draft.key : null;
  useEffect(() => {
    if (fromLink !== null) review.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [fromLink]);

  const next = (prev: Draft | null) => (prev?.key ?? 0) + 1;

  function pick(candidate: PickedCandidate) {
    setDraft((prev) => ({
      key: next(prev),
      title: candidate.title,
      artist: candidate.artist,
      genre: candidate.genre,
      durationSeconds: candidate.durationSeconds,
      source: candidate.source,
      externalId: candidate.externalId,
      from: 'online',
    }));
  }

  function manual(typed: string) {
    setDraft((prev) => ({ key: next(prev), title: typed, from: 'manual' }));
  }

  /** Quick add: the song and artist are in the link's own text; nothing is fetched (BR-03.10). */
  function applyLink() {
    const info = parseChordLink(link);
    if (!info) {
      setLinkError(
        `That does not look like a song page on ${CHORD_SEARCH.label}. Open the chords page and copy its address.`,
      );
      return;
    }
    setLinkError(null);
    setDraft((prev) => ({
      key: next(prev),
      title: info.title,
      artist: info.artist ?? undefined,
      chordUrl: info.chordUrl,
      from: 'link',
    }));
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="quick-add" className="space-y-2">
        <h2 id="quick-add" className="text-sm font-medium">
          Quick add from a chords link
        </h2>
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            applyLink();
          }}
        >
          <div className="min-w-0 flex-1">
            <label htmlFor="quick-add-link" className="sr-only">
              Address of the chords page on {CHORD_SEARCH.label}
            </label>
            <input
              id="quick-add-link"
              type="url"
              inputMode="url"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder="https://tabs.ultimate-guitar.com/tab/…"
              aria-invalid={linkError ? true : undefined}
              aria-describedby={linkError ? 'quick-add-error' : 'quick-add-hint'}
              className="field"
            />
          </div>
          <Button type="submit" variant="outline" disabled={link.trim() === ''}>
            <ClipboardPaste aria-hidden className="size-4" />
            Use link
          </Button>
        </form>
        {linkError ? (
          <p id="quick-add-error" role="alert" className="text-sm text-danger">
            {linkError}
          </p>
        ) : (
          <p id="quick-add-hint" className="text-xs text-muted-foreground">
            Paste the address of a song page on {CHORD_SEARCH.label}. The song name and artist are
            read from the address itself.
          </p>
        )}
      </section>

      <SongSearchPanel isAdmin={isAdmin} onPickCandidate={pick} onManual={manual} autoFocus />

      {draft && (
        <section
          ref={review}
          aria-labelledby="song-details"
          className="scroll-mt-20 border-t border-border pt-6"
        >
          <h2 id="song-details" className="text-lg font-semibold tracking-tight">
            Review and add
          </h2>
          <p className="mt-1 mb-4 text-sm text-muted-foreground">{INTRO[draft.from]}</p>
          <ActionForm
            key={draft.key}
            action={createSongAction}
            submitLabel="Add song"
            pendingLabel="Adding…"
            // A pasted link fills the third field too, so it stays in view.
            moreAfter={draft.chordUrl ? 3 : 2}
            hidden={
              draft.source && draft.externalId
                ? { externalSource: draft.source, externalId: draft.externalId }
                : {}
            }
            fields={songFields({
              title: draft.title,
              artist: draft.artist,
              genre: draft.genre,
              durationSeconds: draft.durationSeconds,
              chordUrl: draft.chordUrl,
            })}
          />
        </section>
      )}
    </div>
  );
}
