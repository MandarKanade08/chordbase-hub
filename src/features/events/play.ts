import type { EventDetail, SetlistItemView } from './service';

/** Where a song sits in an event's setlist, for stepping through it in the play view (FR-18). */
export interface SetlistPlace {
  eventName: string;
  eventHref: string;
  /** 1-based place in the setlist as it is ordered now. */
  position: number;
  total: number;
  previous: { href: string; label: string } | null;
  next: { href: string; label: string } | null;
  item: SetlistItemView;
}

/** The play view of a setlist entry: its song's sheet, knowing which setlist it was opened from. */
export function playHref(eventId: string, item: Pick<SetlistItemView, 'id' | 'song'>): string {
  return `/songs/${item.song.id}/sheet?event=${eventId}&item=${item.id}`;
}

/**
 * Finds the song in the event's setlist. `itemId` picks the exact entry (a song can be on a
 * setlist twice); without it, or when that entry is gone, the song's first entry is used.
 * `null` when the song is not on the setlist: the play view then shows the song on its own.
 */
export function setlistPlace(
  event: Pick<EventDetail, 'id' | 'name' | 'setlist'>,
  songId: string,
  itemId?: string,
): SetlistPlace | null {
  const ofSong = (item: SetlistItemView) => item.song.id === songId;
  let index = event.setlist.findIndex((item) => item.id === itemId && ofSong(item));
  if (index < 0) index = event.setlist.findIndex(ofSong);
  const item = event.setlist[index];
  if (!item) return null;
  const step = (other: SetlistItemView | undefined) =>
    other ? { href: playHref(event.id, other), label: other.song.title } : null;
  return {
    eventName: event.name,
    eventHref: `/events/${event.id}`,
    position: index + 1,
    total: event.setlist.length,
    previous: step(event.setlist[index - 1]),
    next: step(event.setlist[index + 1]),
    item,
  };
}
