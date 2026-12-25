'use client';

import { PenLine, Search } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { searchOnlineAction, searchSongbookAction, type SongbookHit } from '../actions';
import { formatDuration } from '@/lib/music/duration';
import type { Candidate, SearchFailureReason, SearchStatus } from '../online-search';

export interface PickedCandidate {
  title: string;
  artist?: string;
  genre?: string;
  /** Length in seconds, when the online result has one. */
  durationSeconds?: number;
  source: string;
  externalId: string;
}

interface Props {
  isAdmin: boolean;
  /** The member chose an online result: prefill the form. */
  onPickCandidate: (candidate: PickedCandidate) => void;
  /** "Add manually": keep what was typed as the title. */
  onManual: (typed: string) => void;
  /**
   * When given, a song that is already in the Songbook is chosen with a button (for example
   * "add to this setlist") instead of the "Use existing" link to its page.
   */
  onPickExisting?: (song: { id: string; title: string }) => void;
  existingLabel?: string;
  /** Disables the choose buttons while the caller is busy. */
  busy?: boolean;
  /** Put the cursor in the search field as soon as the panel appears. */
  autoFocus?: boolean;
}

type OnlineState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; status: SearchStatus; candidates: Candidate[]; reason?: SearchFailureReason }
  | { kind: 'error'; message: string };

const SONGBOOK_DELAY_MS = 250;
const ONLINE_DELAY_MS = 500;
const ONLINE_MIN_CHARS = 3;

/**
 * Unified song search (FR-14): Songbook matches appear first, online results load afterwards,
 * "Add manually" is always there. Nothing here saves anything.
 */
export function SongSearchPanel({
  isAdmin,
  onPickCandidate,
  onManual,
  onPickExisting,
  existingLabel = 'Use existing',
  busy = false,
  autoFocus = false,
}: Props) {
  const [query, setQuery] = useState('');
  const [songbook, setSongbook] = useState<SongbookHit[]>([]);
  const [online, setOnline] = useState<OnlineState>({ kind: 'idle' });

  const latest = useRef('');
  // At most one online request in flight per user (BR-14.2): a newer query waits for it.
  const inFlight = useRef(false);
  const queued = useRef<string | null>(null);

  const runOnline = useCallback(async (first: string) => {
    if (inFlight.current) {
      queued.current = first;
      return;
    }
    inFlight.current = true;
    let text: string = first;
    for (;;) {
      setOnline({ kind: 'loading' });
      const result = await searchOnlineAction(text);
      if (queued.current !== null) {
        text = queued.current;
        queued.current = null;
        continue;
      }
      inFlight.current = false;
      if (latest.current.trim() === text) {
        setOnline(
          result.ok
            ? {
                kind: 'done',
                status: result.data.status,
                candidates: result.data.candidates,
                reason: result.data.reason,
              }
            : { kind: 'error', message: result.error.message },
        );
      } else {
        // The answer is for text that is no longer in the box: drop it, and do not leave
        // "Searching online…" on screen for a search that is not running.
        setOnline((state) => (state.kind === 'loading' ? { kind: 'idle' } : state));
      }
      return;
    }
  }, []);

  useEffect(() => {
    latest.current = query;
    const text = query.trim();
    if (!text) {
      // Nothing typed: clear what the previous query showed. The timers below do not run.
      const reset = setTimeout(() => {
        setSongbook([]);
        setOnline({ kind: 'idle' });
      }, 0);
      return () => clearTimeout(reset);
    }
    const songbookTimer = setTimeout(async () => {
      const result = await searchSongbookAction(text);
      if (latest.current.trim() === text) setSongbook(result.ok ? result.data : []);
    }, SONGBOOK_DELAY_MS);
    const onlineTimer = setTimeout(
      () =>
        text.length >= ONLINE_MIN_CHARS
          ? void runOnline(text)
          : // Too short for an online search: results of a longer, earlier text do not belong here.
            setOnline((state) => (state.kind === 'done' ? { kind: 'idle' } : state)),
      ONLINE_DELAY_MS,
    );
    return () => {
      clearTimeout(songbookTimer);
      clearTimeout(onlineTimer);
    };
  }, [query, runOnline]);

  const typed = query.trim();

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <label htmlFor="find-song" className="block text-sm font-medium">
          Find a song
        </label>
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            id="find-song"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (typed.length >= ONLINE_MIN_CHARS) void runOnline(typed);
              }
            }}
            placeholder="Title and/or artist"
            autoComplete="off"
            autoFocus={autoFocus}
            aria-describedby="find-song-hint"
            className="field pl-9"
          />
        </div>
        <p id="find-song-hint" className="text-xs text-muted-foreground">
          Your Songbook is searched first, then online. Enter searches online right away.
        </p>
      </div>

      {songbook.length > 0 && (
        <div>
          <h3 className="eyebrow mb-1">In your Songbook</h3>
          <ul className="divide-y divide-border border-y border-border">
            {songbook.map((song) => (
              <li key={song.id} className="flex items-center justify-between gap-3 py-2">
                <ResultText
                  title={song.title}
                  artist={song.artist}
                  note={song.archived ? 'Archived' : undefined}
                />
                <ExistingChoice
                  id={song.id}
                  title={song.title}
                  label={existingLabel}
                  busy={busy}
                  onPick={onPickExisting}
                />
              </li>
            ))}
          </ul>
        </div>
      )}

      <div aria-live="polite">
        {online.kind !== 'idle' && <h3 className="eyebrow mb-1">Online results</h3>}
        {online.kind === 'loading' && (
          <div role="status" className="space-y-3 border-y border-border py-3">
            <span className="sr-only">Searching online…</span>
            <div aria-hidden className="skeleton h-4 w-2/3" />
            <div aria-hidden className="skeleton h-4 w-1/2" />
            <div aria-hidden className="skeleton h-4 w-3/5" />
          </div>
        )}
        {online.kind === 'error' && (
          <p className="text-sm text-muted-foreground">{online.message}</p>
        )}
        {online.kind === 'done' && (
          <OnlineResults
            status={online.status}
            reason={online.reason}
            candidates={online.candidates}
            isAdmin={isAdmin}
            onPick={onPickCandidate}
            onPickExisting={onPickExisting}
            existingLabel={existingLabel}
            busy={busy}
          />
        )}
      </div>

      <Button type="button" variant="outline" size="sm" onClick={() => onManual(typed)}>
        <PenLine aria-hidden className="size-4" />
        <span className="max-w-56 truncate">
          {typed ? `Add “${typed}” manually` : 'Add manually'}
        </span>
      </Button>
    </div>
  );
}

function ResultText({
  title,
  artist,
  note,
}: {
  title: string;
  artist?: string | null;
  note?: string;
}) {
  return (
    <span className="min-w-0">
      <span className="block truncate text-sm font-medium">{title}</span>
      {(artist || note) && (
        <span className="block truncate text-xs text-muted-foreground">
          {[artist, note].filter(Boolean).join(' · ')}
        </span>
      )}
    </span>
  );
}

function ExistingChoice({
  id,
  title,
  label,
  busy,
  onPick,
}: {
  id: string;
  title: string;
  label: string;
  busy: boolean;
  onPick?: (song: { id: string; title: string }) => void;
}) {
  if (!onPick) {
    return (
      <Link href={`/songs/${id}`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
        {label}
      </Link>
    );
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={busy}
      onClick={() => onPick({ id, title })}
    >
      {label}
    </Button>
  );
}

function OnlineResults({
  status,
  reason,
  candidates,
  isAdmin,
  onPick,
  onPickExisting,
  existingLabel,
  busy,
}: {
  status: SearchStatus;
  /** Why the search could not be answered (only with `unavailable`). */
  reason?: SearchFailureReason;
  candidates: Candidate[];
  isAdmin: boolean;
  onPick: (candidate: PickedCandidate) => void;
  onPickExisting?: (song: { id: string; title: string }) => void;
  existingLabel: string;
  busy: boolean;
}) {
  if (status === 'unavailable') {
    // Say why (BR-14.8): "unavailable" alone leaves a member guessing and gives whoever runs the
    // app nothing to go on. The code is the technical name of the failure, never request data.
    return (
      <div className="space-y-1 text-sm text-muted-foreground">
        <p>
          {/* A paused search says so itself ("Online search is paused…"): no second opening. */}
          {reason?.kind !== 'paused' && (
            <>
              <span className="font-medium text-foreground">
                Online search is not working.
              </span>{' '}
            </>
          )}
          {reason?.message ?? 'The reason is not known.'}
        </p>
        <p>You can still add the song manually. Nothing you typed is lost.</p>
        {reason?.code && (
          <p className="text-xs">
            Technical detail: <code>{reason.code}</code>
          </p>
        )}
      </div>
    );
  }
  if (status === 'disabled') {
    return (
      <p className="text-sm text-muted-foreground">
        Online search is switched off. Add songs manually.
      </p>
    );
  }
  if (status === 'not_configured') {
    return (
      <p className="text-sm text-muted-foreground">
        Online search is not set up yet.{' '}
        {isAdmin ? (
          <>
            <Link href="/settings" className="font-medium text-foreground underline">
              Add a contact in Settings
            </Link>{' '}
            to turn it on.
          </>
        ) : (
          'Ask an admin to set it up.'
        )}{' '}
        You can still add songs manually.
      </p>
    );
  }
  if (candidates.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No online matches. Try different words, or add it manually.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border border-y border-border">
      {candidates.map((c) => (
        <li key={c.externalId} className="flex items-center justify-between gap-3 py-2">
          <ResultText
            title={c.title}
            artist={c.artist}
            note={[
              c.year,
              c.durationSeconds && formatDuration(c.durationSeconds),
              c.sourceLabel,
              c.existingSongId && `In Songbook${c.existingArchived ? ' (archived)' : ''}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          />
          {c.existingSongId ? (
            <ExistingChoice
              id={c.existingSongId}
              title={c.title}
              label={existingLabel}
              busy={busy}
              onPick={onPickExisting}
            />
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() =>
                onPick({
                  title: c.title,
                  artist: c.artist,
                  genre: c.genre,
                  durationSeconds: c.durationSeconds,
                  source: c.source,
                  externalId: c.externalId,
                })
              }
            >
              Use this
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
