import { SongLinks, songLinks, type RowLink } from '@/components/song-links';
import { playHref } from '../play';
import type { SetlistItemView } from '../service';

/**
 * What a setlist row links to (see `songLinks`). The sheet opens knowing its setlist, so the play
 * view can step through it. `reading` keeps only what is read while playing.
 */
export function setlistRowLinks(
  eventId: string,
  item: Pick<SetlistItemView, 'id' | 'song'>,
  reading = false,
): RowLink[] {
  return songLinks(item.song, { sheetHref: playHref(eventId, item), reading });
}

export const SetlistRowLinks = SongLinks;
