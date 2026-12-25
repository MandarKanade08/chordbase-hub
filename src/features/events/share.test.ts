import { describe, expect, it } from 'vitest';
import type { EventDetail, SetlistItemView } from './service';
import { CALENDAR_MINUTES, eventCalendar, setlistLines, setlistText } from './share';

const votes = { members: [], interested: 0, notInterested: 0, notVoted: 0, mine: null, open: true };

function item(
  position: number,
  title: string,
  extra: Partial<SetlistItemView> & { artist?: string | null; seconds?: number | null } = {},
): SetlistItemView {
  const { artist = null, seconds = null, ...rest } = extra;
  return {
    id: `00000000-0000-4000-8000-00000000000${position}`,
    position,
    status: 'planned',
    plannedKey: null,
    planNotes: null,
    actualKey: null,
    performanceNotes: null,
    isUnplanned: false,
    playedBefore: null,
    votes,
    song: {
      id: `10000000-0000-4000-8000-00000000000${position}`,
      title,
      artist,
      preferredKey: null,
      chordUrl: null,
      lyricsUrl: null,
      youtubeUrl: null,
      spotifyUrl: null,
      durationSeconds: seconds,
      hasSheet: false,
      archived: false,
    },
    ...rest,
  };
}

type Shared = Parameters<typeof setlistText>[0];

function event(setlist: SetlistItemView[], extra: Partial<EventDetail> = {}): Shared {
  const counted = setlist.filter((i) => i.status !== 'skipped');
  const known = counted.filter((i) => i.song.durationSeconds);
  return {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Friday Jam',
    startsAt: new Date('2026-12-11T13:30:00Z'),
    timeZone: 'Asia/Kolkata',
    venue: 'Meeting room 4',
    description: null,
    status: 'planning',
    updatedAt: new Date('2026-12-10T08:00:00Z'),
    setlist,
    setLength: {
      seconds: known.reduce((sum, i) => sum + (i.song.durationSeconds ?? 0), 0),
      known: known.length,
      unknown: counted.length - known.length,
    },
    ...extra,
  };
}

const URL = 'https://band.example/events/22222222-2222-4222-8222-222222222222';
const SET = [
  item(1, 'Hotel California', { artist: 'Eagles', plannedKey: 'Bm', seconds: 390 }),
  item(2, 'Perfect', { artist: 'Ed Sheeran', plannedKey: 'G', seconds: 263 }),
  item(3, 'Dus Bahane'),
];

describe('setlistText (BR-06.7)', () => {
  it('is the setlist as plain text for a chat, in the band’s time zone', () => {
    expect(setlistText(event(SET), URL)).toBe(
      [
        'Friday Jam',
        'Fri, 11 Dec 2026, 19:00 · Meeting room 4',
        '',
        '1. Hotel California (Eagles) · Bm',
        '2. Perfect (Ed Sheeran) · G',
        '3. Dus Bahane',
        '',
        '3 songs · over 11 min',
        URL,
      ].join('\n'),
    );
  });

  it('leaves out skipped songs, renumbers, and shows the key that was played', () => {
    const played = [
      item(1, 'Opener', { status: 'skipped', seconds: 200 }),
      item(2, 'Second', { status: 'played', plannedKey: 'F#m', actualKey: 'Em', seconds: 240 }),
      item(3, 'Impromptu', { status: 'played', isUnplanned: true, actualKey: 'A', seconds: 180 }),
    ];
    expect(setlistLines(event(played))).toEqual(['1. Second · Em', '2. Impromptu · A']);
    expect(setlistText(event(played), URL)).toContain('\n2 songs · 7 min\n');
  });

  it('says so when there are no songs, and marks a cancelled event', () => {
    const text = setlistText(event([], { status: 'cancelled', venue: null }), URL);
    expect(text).toBe(
      ['Friday Jam (cancelled)', 'Fri, 11 Dec 2026, 19:00', '', 'No songs yet.', '', URL].join(
        '\n',
      ),
    );
  });

  it('counts one song as one song and says nothing about length when none is known', () => {
    expect(setlistText(event([item(1, 'Only One')]), URL)).toContain('\n1 song\n');
  });
});

describe('eventCalendar (BR-06.7)', () => {
  const unfold = (file: string) => file.replace(/\r\n /g, '').split('\r\n');

  it('is a calendar file for the event, with its setlist in the description', () => {
    const file = eventCalendar(
      event(SET, { description: 'Bring capos; cables, too' }),
      URL,
      new Date('2026-12-10T09:00:00Z'),
    );
    const lines = unfold(file);
    expect(lines).toContain('UID:22222222-2222-4222-8222-222222222222@chordbase-hub');
    expect(lines).toContain('DTSTART:20261211T133000Z');
    expect(lines).toContain(`DURATION:PT${CALENDAR_MINUTES}M`);
    expect(lines).toContain('SUMMARY:Friday Jam');
    expect(lines).toContain('LOCATION:Meeting room 4');
    expect(lines).toContain(`URL:${URL}`);
    expect(lines).toContain('STATUS:CONFIRMED');
    expect(lines).toContain('DTSTAMP:20261210T090000Z');
    expect(lines).toContain('LAST-MODIFIED:20261210T080000Z');
    const description = lines.find((l) => l.startsWith('DESCRIPTION:'));
    expect(description).toBe(
      'DESCRIPTION:Bring capos\\; cables\\, too\\n\\nSetlist:\\n1. Hotel California (Eagles) · Bm' +
        `\\n2. Perfect (Ed Sheeran) · G\\n3. Dus Bahane\\n3 songs · over 11 min\\n\\n${URL}`,
    );
  });

  it('gives an event without songs or place just its link, and marks a cancelled one', () => {
    const lines = unfold(
      eventCalendar(event([], { venue: null, status: 'cancelled' }), URL, new Date(0)),
    );
    expect(lines).toContain(`DESCRIPTION:${URL}`);
    expect(lines.some((l) => l.startsWith('LOCATION:'))).toBe(false);
    expect(lines).toContain('STATUS:CANCELLED');
  });

  it('holds exactly what the event page shows: no votes, notes or members', () => {
    const noisy = [
      item(1, 'Song', {
        planNotes: 'private plan note',
        performanceNotes: 'went badly',
        votes: { ...votes, members: [{ userId: 'u1', name: 'Bo Voter', value: 'interested' }] },
      }),
    ];
    const file = eventCalendar(event(noisy), URL, new Date(0));
    const text = setlistText(event(noisy), URL);
    for (const out of [file, text]) {
      expect(out).not.toMatch(/private plan note|went badly|Bo Voter/);
    }
  });
});
