import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getEvent, setlistPlace, type SetlistPlace } from '@/features/events';
import { getServiceCtx, requireMember } from '@/features/members';
import { getPlaylist, playlistPlace } from '@/features/playlists';
import { getSongSheet } from '@/features/songs';
import type { PlaySetlist } from '@/features/songs/components/play-header';
import { SheetMissing } from '@/features/songs/components/sheet-missing';
import { SheetPlayer } from '@/features/songs/components/sheet-player';
import { parseSheet } from '@/lib/music/sheet';
import { DomainError } from '@/lib/result';

export const metadata: Metadata = { title: 'Chord sheet' };
export const dynamic = 'force-dynamic';

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
const UUID = /^[0-9a-f-]{36}$/i;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * The song's place in the setlist it was opened from (`?event=…&item=…`), or `null`: no event
 * given, the event is gone, or the song is no longer on its setlist. The sheet then stands alone.
 */
async function loadPlace(
  ctx: Awaited<ReturnType<typeof getServiceCtx>>,
  songId: string,
  eventId: string | undefined,
  itemId: string | undefined,
): Promise<SetlistPlace | null> {
  if (!eventId || !UUID.test(eventId)) return null;
  try {
    const event = await getEvent(ctx, { id: eventId });
    return setlistPlace(event, songId, itemId && UUID.test(itemId) ? itemId : undefined);
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') return null;
    throw error;
  }
}

/**
 * The same for one of the member's own playlists (`?list=…`, FR-19). Somebody else's playlist is
 * "not found" to the service, so the sheet then stands alone and nothing about that playlist shows.
 */
async function loadPlaylistPlace(
  ctx: Awaited<ReturnType<typeof getServiceCtx>>,
  songId: string,
  playlistId: string | undefined,
): Promise<{ setlist: PlaySetlist; chordUrl: string | null } | null> {
  // Stricter than `UUID`: text that only looks like an id must not reach the database.
  if (!playlistId || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(playlistId))
    return null;
  try {
    const place = playlistPlace(await getPlaylist(ctx, { id: playlistId }), songId);
    if (!place) return null;
    return {
      setlist: {
        name: place.playlistName,
        href: place.playlistHref,
        position: place.position,
        total: place.total,
        previous: place.previous,
        next: place.next,
      },
      chordUrl: place.item.song.chordUrl,
    };
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') return null;
    throw error;
  }
}

export default async function SheetPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    event?: string | string[];
    item?: string | string[];
    list?: string | string[];
  }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  if (!UUID.test(id)) notFound();
  await requireMember();
  const ctx = await getServiceCtx();
  let view;
  try {
    view = await getSongSheet(ctx, { songId: id });
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') notFound();
    throw error;
  }
  // Where the sheet was opened from: an event's setlist, or else one of the member's playlists.
  const place = await loadPlace(ctx, id, first(query.event), first(query.item));
  const from: { setlist: PlaySetlist; chordUrl: string | null } | null = place
    ? {
        setlist: {
          name: place.eventName,
          href: place.eventHref,
          position: place.position,
          total: place.total,
          previous: place.previous,
          next: place.next,
        },
        chordUrl: place.item.song.chordUrl,
      }
    : await loadPlaylistPlace(ctx, id, first(query.list));
  const setlist = from?.setlist;
  const { song, sheet } = view;

  if (!sheet) {
    // Stepping through a setlist or playlist: the song keeps its place and points to its chords
    // elsewhere.
    if (from) {
      return (
        <SheetMissing
          songId={song.id}
          title={song.title}
          artist={song.artist}
          chordUrl={from.chordUrl}
          setlist={from.setlist}
        />
      );
    }
    // No sheet yet: the place to be is the editor.
    redirect(`/songs/${id}/sheet/edit`);
  }

  return (
    <SheetPlayer
      // A new song starts at the top, not scrolling: nothing carries over from the one before.
      key={song.id}
      songId={song.id}
      title={song.title}
      artist={song.artist}
      details={{ key: sheet.key, capo: sheet.capo, tempo: sheet.tempo, note: sheet.note }}
      durationSeconds={song.durationSeconds}
      lines={parseSheet(sheet.body)}
      lastChanged={`${sheet.updatedByName}, ${dateFormat.format(sheet.updatedAt)}`}
      setlist={setlist}
    />
  );
}
