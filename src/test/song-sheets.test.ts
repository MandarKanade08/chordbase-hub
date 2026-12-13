import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { playHref, setlistPlace } from '@/features/events/play';
import { createEvent, getEvent } from '@/features/events/service';
import { addSetlistItem } from '@/features/events/setlist';
import { createEventInputSchema } from '@/features/events/validation';
import { createSong, listSongs } from '@/features/songs/service';
import { saveSongSheet } from '@/features/songs/sheet';
import {
  createSongInputSchema,
  listSongsInputSchema,
  saveSongSheetInputSchema,
} from '@/features/songs/validation';
import type { Actor } from '@/lib/authz';
import { createWorld, type World } from './members';

// Chord sheets seen from another feature: a setlist row knows whether its song has one (FR-18).

let w: World;
let member: Actor;
beforeAll(async () => {
  w = await createWorld();
  member = await w.addMember('bob@example.com', 'Bo');
});
afterAll(async () => {
  await w.close();
});

describe('chord sheets on a setlist (BR-18.6)', () => {
  it('tells each row whether the song has a sheet', async () => {
    const song = (title: string) =>
      createSong(w.ctx(member), createSongInputSchema.parse({ title }));
    const withSheet = await song('On The Setlist');
    const without = await song('Also On The Setlist');
    await saveSongSheet(
      w.ctx(member),
      saveSongSheetInputSchema.parse({ songId: withSheet.id, body: 'Am  G' }),
    );
    const event = await createEvent(
      w.ctx(member),
      createEventInputSchema.parse({
        name: 'Sheet Night',
        type: 'jam',
        startsAt: '2026-02-01T19:00',
      }),
    );
    await addSetlistItem(w.ctx(member), { eventId: event.id, songId: withSheet.id });
    await addSetlistItem(w.ctx(member), { eventId: event.id, songId: without.id });

    const detail = await getEvent(w.ctx(member), { id: event.id });
    const { setlist } = detail;
    expect(setlist.map((i) => [i.song.title, i.song.hasSheet])).toEqual([
      ['On The Setlist', true],
      ['Also On The Setlist', false],
    ]);

    // Songbook and Home rows know it too: the row then opens the sheet (BR-18.6).
    const list = await listSongs(w.ctx(member), listSongsInputSchema.parse({ sort: 'title' }));
    expect(list.items.map((i) => [i.title, i.hasSheet])).toEqual([
      ['Also On The Setlist', false],
      ['On The Setlist', true],
    ]);

    // The play view steps through the setlist, songs without a sheet included.
    expect(setlistPlace(detail, withSheet.id)).toMatchObject({
      eventName: 'Sheet Night',
      eventHref: `/events/${event.id}`,
      position: 1,
      total: 2,
      previous: null,
      next: { label: 'Also On The Setlist', href: playHref(event.id, setlist[1]!) },
    });
    expect(setlistPlace(detail, without.id, setlist[1]!.id)).toMatchObject({
      position: 2,
      previous: { label: 'On The Setlist' },
      next: null,
    });
    // An entry that is gone falls back to the song's place; a song not on the setlist has none.
    expect(setlistPlace(detail, without.id, setlist[0]!.id)?.position).toBe(2);
    expect(setlistPlace(detail, event.id)).toBeNull();
  });
});
