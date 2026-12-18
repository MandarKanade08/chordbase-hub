import type { PlaylistDetail, PlaylistItemView } from './service';

/** Where a song sits in a playlist, for stepping through it in the play view (BR-19.7). */
export interface PlaylistPlace {
  playlistName: string;
  playlistHref: string;
  /** 1-based place in the playlist as it is ordered now. */
  position: number;
  total: number;
  previous: { href: string; label: string } | null;
  next: { href: string; label: string } | null;
  item: PlaylistItemView;
}

export function playlistHref(playlistId: string): string {
  return `/playlists/${playlistId}`;
}

/** The play view of a song, knowing which playlist it was opened from. */
export function playlistPlayHref(playlistId: string, songId: string): string {
  return `/songs/${songId}/sheet?list=${playlistId}`;
}

/**
 * Finds the song in the playlist (a song is in a playlist at most once). `null` when it is not
 * there: the play view then shows the song on its own.
 */
export function playlistPlace(playlist: PlaylistDetail, songId: string): PlaylistPlace | null {
  const index = playlist.items.findIndex((item) => item.song.id === songId);
  const item = playlist.items[index];
  if (!item) return null;
  const step = (other: PlaylistItemView | undefined) =>
    other ? { href: playlistPlayHref(playlist.id, other.song.id), label: other.song.title } : null;
  return {
    playlistName: playlist.name,
    playlistHref: playlistHref(playlist.id),
    position: index + 1,
    total: playlist.items.length,
    previous: step(playlist.items[index - 1]),
    next: step(playlist.items[index + 1]),
    item,
  };
}
