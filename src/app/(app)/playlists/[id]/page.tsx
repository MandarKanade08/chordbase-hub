import { ChevronRight, Play } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/action-form';
import { PageHeader, Section } from '@/components/layout/page-header';
import { buttonVariants } from '@/components/ui/button';
import { LIMITS } from '@/config/app';
import { getServiceCtx, requireMember } from '@/features/members';
import { getPlaylist, playlistPlayHref } from '@/features/playlists';
import {
  addSongToPlaylistAction,
  deletePlaylistAction,
  renamePlaylistAction,
} from '@/features/playlists/actions';
import { PlaylistView } from '@/features/playlists/components/playlist-view';
import { SearchBox } from '@/features/songs/components/search-box';
import { listSongs } from '@/features/songs/service';
import { listSongsInputSchema } from '@/features/songs/validation';
import { describeTotal, sumDurations } from '@/lib/music/duration';
import { DomainError } from '@/lib/result';

export const metadata: Metadata = { title: 'Playlist' };
export const dynamic = 'force-dynamic';

/** A real id, so that anything else is "not found" before it reaches the database. */
const PLAYLIST_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** How many Songbook matches the "Add songs" search shows at once. */
const SEARCH_RESULTS = 10;

async function loadPlaylist(id: string) {
  try {
    return await getPlaylist(await getServiceCtx(), { id });
  } catch (error) {
    // Not found, or somebody else's: the same page either way (ADR-0024).
    if (error instanceof DomainError && error.code === 'NOT_FOUND') notFound();
    throw error;
  }
}

export default async function PlaylistPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { id } = await params;
  const { q: rawQ } = await searchParams;
  if (!PLAYLIST_ID.test(id)) notFound();
  await requireMember();
  const playlist = await loadPlaylist(id);

  // At most what the Songbook search accepts; longer text would be dropped and match everything.
  const q = ((Array.isArray(rawQ) ? rawQ[0] : rawQ) ?? '').trim().slice(0, 100);
  const found = q
    ? await listSongs(
        await getServiceCtx(),
        listSongsInputSchema.parse({ q, sort: 'title', pageSize: SEARCH_RESULTS }),
      )
    : null;
  const inPlaylist = new Set(playlist.items.map((item) => item.song.id));
  const count = playlist.items.length;
  const full = count >= LIMITS.maxPlaylistSongs;
  const first = playlist.items[0];
  // How long the playlist runs, from the lengths the band has noted on its songs (BR-07.8).
  const length = describeTotal(
    sumDurations(playlist.items.map((item) => item.song.durationSeconds)),
  );
  // An event can start with these songs (BR-06.6); archived ones would be left out.
  const usable = playlist.items.some((item) => !item.song.archived);

  return (
    <div className="space-y-8">
      <PageHeader
        back={{ href: '/playlists', label: 'My playlists' }}
        title={playlist.name}
        description={`${count === 0 ? 'No songs yet' : `${count} song${count === 1 ? '' : 's'}`}${length ? ` · ${length}` : ''} · Only you can see this`}
        action={
          first && (
            <Link href={playlistPlayHref(playlist.id, first.song.id)} className={buttonVariants()}>
              <Play aria-hidden className="size-4" />
              Play through
            </Link>
          )
        }
      />

      {count === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          No songs yet. Search the Songbook below and press Add.
        </p>
      ) : (
        <PlaylistView
          // Which songs, not their order: adding or removing starts the view afresh, while a
          // reorder keeps it (and the keyboard focus on the arrow that was pressed).
          key={playlist.items
            .map((item) => item.id)
            .sort()
            .join(',')}
          playlistId={playlist.id}
          items={playlist.items}
        />
      )}

      {usable && (
        <p className="text-sm text-muted-foreground">
          Playing these with the band?{' '}
          <Link
            href={`/events/new?from=playlist:${playlist.id}`}
            className="font-medium text-foreground underline"
          >
            Create an event from this playlist
          </Link>
          . The band sees the songs of the event, never this playlist or your notes.
        </p>
      )}

      <Section title="Add songs" id="add-songs">
        {full ? (
          <p className="text-sm text-muted-foreground">
            This playlist holds {LIMITS.maxPlaylistSongs} songs, the most one playlist can have.
            Remove one to add another.
          </p>
        ) : (
          <div className="space-y-3">
            <SearchBox initial={q} />
            {!found && (
              <p className="text-sm text-muted-foreground">
                Search the band’s Songbook by title or artist. A song that is not in the Songbook
                yet is{' '}
                <Link href="/songs/new" className="font-medium text-foreground underline">
                  added there
                </Link>{' '}
                first.
              </p>
            )}
            {found && found.items.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No song in the Songbook matches “{q}”.{' '}
                <Link href="/songs/new" className="font-medium text-foreground underline">
                  Add it to the Songbook
                </Link>{' '}
                first, then come back.
              </p>
            )}
            {found && found.items.length > 0 && (
              <ul className="divide-y divide-border border-y border-border">
                {found.items.map((song) => (
                  <li key={song.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{song.title}</span>
                      {song.artist && (
                        <span className="block truncate text-sm text-muted-foreground">
                          {song.artist}
                        </span>
                      )}
                    </span>
                    {inPlaylist.has(song.id) ? (
                      <span className="shrink-0 text-sm text-muted-foreground">
                        In this playlist
                      </span>
                    ) : (
                      <ActionForm
                        inline
                        variant="outline"
                        className="shrink-0 text-right"
                        action={addSongToPlaylistAction}
                        hidden={{ playlistId: playlist.id, songId: song.id }}
                        submitLabel="Add"
                        pendingLabel="Adding…"
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
            {found?.hasNext && (
              <p className="text-sm text-muted-foreground">
                More songs match. Type more of the name to narrow it down.
              </p>
            )}
          </div>
        )}
      </Section>

      <div className="border-t border-border">
        <details className="group border-b border-border">
          <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 text-sm font-medium">
            Rename or delete
            <ChevronRight
              aria-hidden
              className="size-4 text-muted-foreground transition-transform group-open:rotate-90"
            />
          </summary>
          <div className="space-y-6 pt-2 pb-6">
            <ActionForm
              className="max-w-md"
              action={renamePlaylistAction}
              submitLabel="Save name"
              pendingLabel="Saving…"
              hidden={{ id: playlist.id }}
              fields={[{ name: 'name', label: 'Name', defaultValue: playlist.name }]}
            />
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="text-sm text-muted-foreground">
                Deleting removes this playlist for good. The songs stay in the Songbook.
              </p>
              <ActionForm
                inline
                variant="danger"
                action={deletePlaylistAction}
                hidden={{ id: playlist.id }}
                submitLabel="Delete playlist"
                pendingLabel="Deleting…"
                confirm={{ message: `Delete “${playlist.name}”?`, label: 'Delete' }}
              />
            </div>
          </div>
        </details>
      </div>
    </div>
  );
}
