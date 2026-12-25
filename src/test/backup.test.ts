import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { account } from '@/lib/auth/schema';
import { activityEvents } from '@/lib/activity/schema';
import { collectExport, csvCell, exportCsv, exportJson, toCsv } from '@/lib/backup/export';
import { EXPORT_VERSION, exportSchema } from '@/lib/backup/format';
import { exportFileName, statusFor } from '@/lib/backup/http';
import { parseExport, restoreExport } from '@/lib/backup/restore';
import { recordPerformance } from '@/features/events/performance';
import { addSetlistItem, castVote } from '@/features/events/setlist';
import { createEvent, setEventStatus } from '@/features/events/service';
import { createEventInputSchema, recordPerformanceInputSchema } from '@/features/events/validation';
import { acceptInvite, createInvite, updateProfile } from '@/features/members/service';
import {
  addPlaylistSong,
  createPlaylist,
  getPlaylist,
  setPlaylistItemNote,
} from '@/features/playlists/service';
import { archiveSong, createSong } from '@/features/songs/service';
import { saveSongSheet } from '@/features/songs/sheet';
import { createSongInputSchema, saveSongSheetInputSchema } from '@/features/songs/validation';
import type { Actor } from '@/lib/authz';
import { DomainError } from '@/lib/result';
import { PASSWORD, addOtherBand, createWorld, type World } from './members';
import { createTestDb, rowsOf } from './pglite';

let w: World;
let member: Actor;
let outsider: Actor;

beforeAll(async () => {
  w = await createWorld();
  member = await w.addMember('bob@example.com', 'Bo');
  // A member without an email and with a full profile, so the export has to carry both.
  const invite = await createInvite(w.ctx(w.admin), {});
  const noMail = await acceptInvite(w.ctx(null), {
    token: invite.token,
    name: 'No Mail',
    loginId: 'no.mail',
    password: PASSWORD,
    clientKey: 'backup',
  });
  await updateProfile(w.ctx({ userId: noMail.userId, bandId: w.band, role: 'member' }), {
    name: 'No Mail',
    avatar: 'drums',
    instruments: 'Drums',
    bio: 'Keeps time.',
  });

  const ctx = (a: Actor) => w.ctx(a);
  const song = (title: string, extra: Record<string, unknown> = {}) =>
    createSong(ctx(member), createSongInputSchema.parse({ title, ...extra }));
  const hotel = await song('Hotel California', {
    artist: 'Eagles',
    tags: 'classic, slow',
    chordUrl: 'https://example.com/chords',
    lyricsUrl: 'https://example.com/lyrics',
    notes: 'Intro "slow", then build',
    // Typed as a member types it; stored and exported as seconds (BR-03.13).
    duration: '6:30',
  });
  await saveSongSheet(
    ctx(member),
    saveSongSheetInputSchema.parse({
      songId: hotel.id,
      body: '# Intro\nBm  F#  A  E\n\n[Verse]\nBm        F#\nwords go here',
      key: 'Bm',
      capo: '2',
      tempo: '74',
      note: 'Twelve-string on the intro',
    }),
  );
  const formula = await song('=HYPERLINK("http://evil.example","x")', { artist: '@admin' });
  const shelved = await song('Shelved');
  await archiveSong(ctx(w.admin), { id: shelved.id });

  const gig = await createEvent(
    ctx(member),
    createEventInputSchema.parse({
      name: 'Summer gig',
      startsAt: '2026-01-10T19:00',
      venue: 'Pub',
    }),
  );
  const one = await addSetlistItem(ctx(member), { eventId: gig.id, songId: hotel.id });
  const two = await addSetlistItem(ctx(member), { eventId: gig.id, songId: formula.id });
  await castVote(ctx(member), { setlistItemId: one.id, value: 'interested' });
  await castVote(ctx(w.admin), { setlistItemId: two.id, value: 'not_interested' });
  await recordPerformance(
    ctx(member),
    recordPerformanceInputSchema.parse({ id: one.id, status: 'played', actualKey: 'Bm' }),
  );
  await recordPerformance(
    ctx(member),
    recordPerformanceInputSchema.parse({ id: two.id, status: 'skipped' }),
  );
  await setEventStatus(ctx(member), { id: gig.id, status: 'completed' });
  await createEvent(
    ctx(member),
    createEventInputSchema.parse({ name: 'Next rehearsal', startsAt: '2026-02-01T19:00' }),
  );
  // Personal playlists (FR-19): one with songs and a note, one empty, each with its own owner.
  const practice = await createPlaylist(ctx(member), { name: 'Bo practises' });
  await addPlaylistSong(ctx(member), { playlistId: practice.id, songId: formula.id });
  await addPlaylistSong(ctx(member), { playlistId: practice.id, songId: hotel.id });
  const [firstEntry] = (await getPlaylist(ctx(member), { id: practice.id })).items;
  await setPlaylistItemNote(ctx(member), { id: firstEntry!.id, note: 'Slowly' });
  await createPlaylist(ctx(w.admin), { name: 'Ada alone' });

  outsider = await addOtherBand(w);
  await createSong(w.ctx(outsider), createSongInputSchema.parse({ title: 'Not in the export' }));
  await createPlaylist(w.ctx(outsider), { name: 'Not in the export either' });
});
afterAll(async () => {
  await w.close();
});

describe('JSON export (FR-12, BR-12.1)', () => {
  it('matches the published schema and holds all band data', async () => {
    const data = await exportJson(w.ctx(w.admin));
    expect(exportSchema.safeParse(data).success).toBe(true);
    expect(data.exportVersion).toBe(5);
    // A song's length is in the file in seconds; a song without one says so with null.
    expect(
      [...data.songs]
        .sort((a, b) => a.title.localeCompare(b.title))
        .map((s) => [s.title, s.durationSeconds]),
    ).toEqual([
      ['=HYPERLINK("http://evil.example","x")', null],
      ['Hotel California', 390],
      ['Shelved', null],
    ]);
    // Every member's playlists are in the file, with their owner, order and notes.
    expect(data.playlists.map((p) => p.name).sort()).toEqual(['Ada alone', 'Bo practises']);
    const practice = data.playlists.find((p) => p.name === 'Bo practises');
    expect(practice?.ownerId).toBe(member.userId);
    expect(
      data.playlistItems
        .filter((i) => i.playlistId === practice?.id)
        .map((i) => [i.position, data.songs.find((s) => s.id === i.songId)?.title, i.note]),
    ).toEqual([
      [1, '=HYPERLINK("http://evil.example","x")', 'Slowly'],
      [2, 'Hotel California', null],
    ]);
    expect(JSON.stringify(data)).not.toContain('Not in the export');
    expect(data.songSheets).toHaveLength(1);
    expect(data.songSheets[0]).toMatchObject({
      songId: data.songs.find((s) => s.title === 'Hotel California')?.id,
      body: '# Intro\nBm  F#  A  E\n\n[Verse]\nBm        F#\nwords go here',
      key: 'Bm',
      capo: 2,
      tempo: 74,
      note: 'Twelve-string on the intro',
    });
    expect(data.band.name).toBeTruthy();
    const byLoginId = [...data.members].sort((a, b) => a.loginId.localeCompare(b.loginId));
    expect(byLoginId.map((m) => [m.loginId, m.email])).toEqual([
      ['ada', 'ada@example.com'],
      ['bob', 'bob@example.com'],
      ['no.mail', null],
    ]);
    expect(byLoginId[2]).toMatchObject({
      avatar: 'drums',
      instruments: 'Drums',
      bio: 'Keeps time.',
    });
    // The address that stands in for "no email" inside the auth tables never leaves them.
    expect(JSON.stringify(data)).not.toContain('no-email.invalid');
    const hotel = data.songs.find((s) => s.title === 'Hotel California');
    expect(hotel).toMatchObject({ lyricsUrl: 'https://example.com/lyrics' });
    expect(hotel).not.toHaveProperty('status');
    expect(data.songs.map((s) => s.title)).toContain('Shelved');
    expect(data.songs.find((s) => s.title === 'Shelved')?.archivedAt).not.toBeNull();
    expect(data.events).toHaveLength(2);
    expect(data.setlistItems).toHaveLength(2);
    expect(data.votes).toHaveLength(2);
  });

  it('never leaks another band’s data', async () => {
    const data = await exportJson(w.ctx(w.admin));
    expect(data.songs.map((s) => s.title)).not.toContain('Not in the export');
  });

  it('has no password, hash, token or session fields anywhere (AC-12)', async () => {
    const text = JSON.stringify(await exportJson(w.ctx(w.admin)));
    for (const forbidden of ['password', 'passwordHash', 'token', 'session', 'secret']) {
      expect(text.toLowerCase()).not.toContain(`"${forbidden.toLowerCase()}"`);
    }
    // The stored hash is a long scrypt string; none of it may appear.
    const hashes = rowsOf<{ password: string }>(
      await w.db.execute(sql`select password from account`),
    );
    for (const { password } of hashes) {
      if (password) expect(text).not.toContain(password);
    }
  });

  it('is refused for members and anonymous callers', async () => {
    await expect(exportJson(w.ctx(member))).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(exportJson(w.ctx(null))).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(exportCsv(w.ctx(member), 'songs')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('records the download in the activity log', async () => {
    await exportJson(w.ctx(w.admin));
    const rows = await w.db
      .select()
      .from(activityEvents)
      .where(and(eq(activityEvents.verb, 'export.downloaded'), eq(activityEvents.bandId, w.band)));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]?.summary).toMatch(/downloaded/);
  });
});

describe('CSV export', () => {
  it('prefixes cells that a spreadsheet would run as formulas', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-1')).toBe("'-1");
    expect(csvCell('@user')).toBe("'@user");
    expect(csvCell('\tx')).toBe("'\tx");
    expect(csvCell('plain')).toBe('plain');
  });

  it('quotes commas, quotes and line breaks and leaves empties blank', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(0)).toBe('0');
    expect(csvCell(true)).toBe('true');
  });

  it('writes the Songbook with play numbers and neutralised formulas', async () => {
    const csv = await exportCsv(w.ctx(w.admin), 'songs');
    const lines = csv.trimEnd().split('\r\n');
    expect(lines[0]).toMatch(/^Title,Artist,Preferred key,Genre,Tags,Chords link,Lyrics link,/);
    // The length is the last column, so the columns that were there before keep their places.
    expect(lines[0]).toMatch(/,Times played,Last played,Last key,Length$/);
    expect(lines[0]).not.toContain('Status');
    const hotel = lines.find((l) => l.startsWith('Hotel California'));
    expect(hotel).toContain('classic; slow');
    expect(hotel).toContain('"Intro ""slow"", then build"');
    // Written with hours, so a spreadsheet reads a length of time and not a time of day.
    expect(hotel).toMatch(/,1,2026-01-10T19:00:00.000Z,Bm,0:06:30$/);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil.example"",""x"")"`);
    expect(csv).toContain("'@admin");
    // A song without a length leaves the cell empty.
    expect(lines.find((l) => l.startsWith('Shelved'))).toMatch(/,yes,0,,,$/);
  });

  it('writes performances (played and skipped only), oldest first', async () => {
    const csv = await exportCsv(w.ctx(w.admin), 'performances');
    const lines = csv.trimEnd().split('\r\n');
    expect(lines[0]).toMatch(/^Event date,Event,/);
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('Summer gig');
    expect(lines[1]).toContain('Hotel California');
    expect(lines[1]).toContain(',played,');
    expect(lines[2]).toContain(',skipped,');
  });

  it('ignores cancelled events when counting plays', async () => {
    const data = await collectExport(w.db, w.band, w.clock.now());
    const cancelled = structuredClone(data);
    cancelled.events.forEach((e) => (e.status = 'cancelled'));
    const row = toCsv(cancelled, 'songs')
      .split('\r\n')
      .find((l) => l.startsWith('Hotel California'));
    expect(row).toMatch(/,0,,,0:06:30$/);
  });
});

describe('export helpers', () => {
  it('maps failures to HTTP statuses without leaking detail', () => {
    expect(statusFor(new DomainError('FORBIDDEN', 'No.'))).toEqual({ status: 403, message: 'No.' });
    expect(statusFor(new DomainError('UNAUTHENTICATED', 'Sign in.')).status).toBe(401);
    expect(statusFor(new Error('db password is hunter2'))).toEqual({
      status: 500,
      message: 'The export failed.',
    });
  });

  it('names files by date', () => {
    expect(exportFileName('export', 'json', new Date('2026-12-10T08:00:00Z'))).toBe(
      'chordbase-hub-export-2026-12-10.json',
    );
  });
});

/** A song as the releases before version 5 exported it: without a length. */
const withoutLength = (song: Record<string, unknown>): Record<string, unknown> => {
  const old = { ...song };
  delete old.durationSeconds;
  return old;
};

describe('restore (BR-12.3)', () => {
  it('round-trips: export → restore into an empty database → identical export', async () => {
    const original = await exportJson(w.ctx(w.admin));
    const fresh = await createTestDb();
    try {
      const summary = await restoreExport(fresh.db, parseExport(JSON.stringify(original)), {
        adminPassword: 'a brand new password',
      });
      expect(summary).toMatchObject({
        songs: 3,
        songSheets: 1,
        playlists: 2,
        events: 2,
        setlistItems: 2,
        votes: 2,
      });
      expect(summary.signInLoginId).toBe('ada');
      expect(summary.members).toBe(3);

      const again = await collectExport(fresh.db, original.band.id, new Date(original.exportedAt));
      expect(again).toEqual(original);

      // Only the bootstrap admin can sign in; everyone else needs a reset link.
      const accounts = await fresh.db.select().from(account);
      expect(accounts).toHaveLength(1);
      expect(accounts[0]?.userId).toBe(original.members.find((m) => m.role === 'admin')?.userId);
    } finally {
      await fresh.close();
    }
  });

  it('refuses a database that already holds data', async () => {
    const original = await collectExport(w.db, w.band, w.clock.now());
    await expect(
      restoreExport(w.db, original, { adminPassword: 'a brand new password' }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('rolls back completely when something is wrong in the middle', async () => {
    const original = await collectExport(w.db, w.band, w.clock.now());
    const broken = structuredClone(original);
    broken.setlistItems[0]!.songId = '00000000-0000-4000-8000-000000000000';
    const fresh = await createTestDb();
    try {
      await expect(
        restoreExport(fresh.db, broken, { adminPassword: 'a brand new password' }),
      ).rejects.toBeDefined();
      const left = rowsOf<{ n: string }>(
        await fresh.db.execute(sql`select count(*)::text as n from "user"`),
      );
      expect(left[0]?.n).toBe('0');
    } finally {
      await fresh.close();
    }
  });

  it('rejects files it does not understand', async () => {
    expect(() => parseExport('not json')).toThrow(/not valid JSON/);
    expect(() => parseExport('{"exportVersion":6}')).toThrow(/version 6/);
    expect(() => parseExport('{"exportVersion":5}')).toThrow(/does not match/);
    expect(() => parseExport('{"exportVersion":4}')).toThrow(/does not match/);
    expect(() => parseExport('{"exportVersion":3}')).toThrow(/does not match/);
    expect(() => parseExport('{"exportVersion":2}')).toThrow(/does not match/);
    expect(() => parseExport('null')).toThrow(/version undefined/);
    expect(() => parseExport('{"exportVersion":1}')).toThrow(/does not match/);
  });

  it('needs an active admin and a long enough password', async () => {
    const original = await collectExport(w.db, w.band, w.clock.now());
    const noAdmin = structuredClone(original);
    noAdmin.members.forEach((m) => (m.role = 'member'));
    const fresh = await createTestDb();
    try {
      await expect(restoreExport(fresh.db, noAdmin, {})).rejects.toThrow(/no active admin/);
      await expect(restoreExport(fresh.db, original, { adminPassword: 'short' })).rejects.toThrow(
        /at least 10/,
      );
      // Without a password the data still loads; nobody can sign in until a reset link exists.
      const summary = await restoreExport(fresh.db, original, {});
      expect(summary.signInLoginId).toBeNull();
    } finally {
      await fresh.close();
    }
  });

  it('still restores a version 1 file: login IDs come from the emails, the song status is dropped', async () => {
    const current = await collectExport(w.db, w.band, w.clock.now());
    expect(current.exportVersion).toBe(EXPORT_VERSION);
    // The same data as release 1 wrote it.
    const { songSheets: _sheets, ...withoutSheets } = current;
    expect(_sheets).toHaveLength(1);
    const v1 = {
      ...withoutSheets,
      exportVersion: 1,
      members: current.members.map(({ userId, name, email, role, active, joinedAt }) => ({
        userId,
        name,
        email: email ?? '',
        role,
        active,
        joinedAt,
      })),
      songs: current.songs.map((song) => {
        const old: Record<string, unknown> = { ...song, status: 'ready' };
        delete old.lyricsUrl;
        delete old.durationSeconds;
        return old;
      }),
    };
    const parsed = parseExport(JSON.stringify(v1));
    expect(parsed.exportVersion).toBe(EXPORT_VERSION);
    expect(
      parsed.members.map((m) => [m.loginId, m.email]).sort((a, b) => a[0]!.localeCompare(b[0]!)),
    ).toEqual([
      ['ada', 'ada@example.com'],
      ['bob', 'bob@example.com'],
      ['nomail', null], // no email in the file: the ID comes from the name
    ]);
    expect(parsed.songs.every((s) => s.lyricsUrl === null && !('status' in s))).toBe(true);
    expect(parsed.songs.every((s) => s.durationSeconds === null)).toBe(true);
    expect(parsed.songSheets).toEqual([]);

    const fresh = await createTestDb();
    try {
      const summary = await restoreExport(fresh.db, parsed, {
        adminPassword: 'a brand new password',
      });
      expect(summary).toMatchObject({
        members: 3,
        songs: current.songs.length,
        signInLoginId: 'ada',
      });
      const users = rowsOf<{ username: string }>(
        await fresh.db.execute(sql`select username from "user" order by username`),
      );
      expect(users.map((u) => u.username)).toEqual(['ada', 'bob', 'nomail']);
    } finally {
      await fresh.close();
    }
  });

  it('still restores a version 2 file, which has no chord sheets', async () => {
    const current = await collectExport(w.db, w.band, w.clock.now());
    const v2: Record<string, unknown> = {
      ...current,
      exportVersion: 2,
      songs: current.songs.map(withoutLength),
    };
    delete v2.songSheets;
    const parsed = parseExport(JSON.stringify(v2));
    expect(parsed.exportVersion).toBe(EXPORT_VERSION);
    expect(parsed.songSheets).toEqual([]);
    // Everything about the songs is as in the file; the length, which it never had, is "not known".
    expect(parsed.songs).toEqual(current.songs.map((s) => ({ ...s, durationSeconds: null })));
    const fresh = await createTestDb();
    try {
      const summary = await restoreExport(fresh.db, parsed, {});
      expect(summary).toMatchObject({ songs: current.songs.length, songSheets: 0 });
    } finally {
      await fresh.close();
    }
  });

  it('still restores a version 3 file, which has no personal playlists', async () => {
    const current = await collectExport(w.db, w.band, w.clock.now());
    const v3: Record<string, unknown> = {
      ...current,
      exportVersion: 3,
      songs: current.songs.map(withoutLength),
    };
    delete v3.playlists;
    delete v3.playlistItems;
    const parsed = parseExport(JSON.stringify(v3));
    expect(parsed.exportVersion).toBe(EXPORT_VERSION);
    expect(parsed.playlists).toEqual([]);
    expect(parsed.playlistItems).toEqual([]);
    expect(parsed.songSheets).toEqual(current.songSheets);
    const fresh = await createTestDb();
    try {
      const summary = await restoreExport(fresh.db, parsed, {});
      expect(summary).toMatchObject({ songs: current.songs.length, songSheets: 1, playlists: 0 });
    } finally {
      await fresh.close();
    }
  });

  it('still restores a version 4 file, which has no song lengths', async () => {
    const current = await collectExport(w.db, w.band, w.clock.now());
    expect(current.songs.some((s) => s.durationSeconds !== null)).toBe(true);
    // The same data as the release before song lengths wrote it.
    const v4 = { ...current, exportVersion: 4, songs: current.songs.map(withoutLength) };
    const parsed = parseExport(JSON.stringify(v4));
    expect(parsed.exportVersion).toBe(EXPORT_VERSION);
    expect(parsed.songs).toEqual(current.songs.map((s) => ({ ...s, durationSeconds: null })));
    // Nothing else is touched on the way.
    expect({ ...parsed, songs: [], exportVersion: 0 }).toEqual({
      ...current,
      songs: [],
      exportVersion: 0,
    });

    const fresh = await createTestDb();
    try {
      const summary = await restoreExport(fresh.db, parsed, {
        adminPassword: 'a brand new password',
      });
      expect(summary).toMatchObject({
        songs: current.songs.length,
        songSheets: 1,
        playlists: 2,
        signInLoginId: 'ada',
      });
      const lengths = rowsOf<{ n: string }>(
        await fresh.db.execute(
          sql`select count(*)::text as n from songs where duration_seconds is not null`,
        ),
      );
      expect(lengths[0]?.n).toBe('0');
    } finally {
      await fresh.close();
    }
  });

  it('refuses a song length the app itself would refuse', async () => {
    const original = await collectExport(w.db, w.band, w.clock.now());
    for (const bad of [0, -5, 7201, 12.5, '3:45']) {
      const file = structuredClone(original) as unknown as { songs: Record<string, unknown>[] };
      file.songs[0]!.durationSeconds = bad;
      expect(() => parseExport(JSON.stringify(file)), String(bad)).toThrow(/durationSeconds/);
    }
  });

  it('refuses a playlist without its owner, or an entry without its playlist', async () => {
    const original = await collectExport(w.db, w.band, w.clock.now());
    const noOwner = structuredClone(original);
    noOwner.playlists[0]!.ownerId = 'nobody';
    const noPlaylist = structuredClone(original);
    noPlaylist.playlistItems[0]!.playlistId = '00000000-0000-4000-8000-000000000000';
    const fresh = await createTestDb();
    try {
      for (const file of [noOwner, noPlaylist]) {
        await expect(
          restoreExport(fresh.db, file, { adminPassword: 'a brand new password' }),
        ).rejects.toThrow(/playlist/);
      }
      const left = rowsOf<{ n: string }>(
        await fresh.db.execute(sql`select count(*)::text as n from "user"`),
      );
      expect(left[0]?.n).toBe('0');
    } finally {
      await fresh.close();
    }
  });

  it('refuses a file whose members have an invalid or repeated login ID', async () => {
    const original = await collectExport(w.db, w.band, w.clock.now());
    const repeated = structuredClone(original);
    repeated.members[1]!.loginId = repeated.members[0]!.loginId;
    const invalid = structuredClone(original);
    invalid.members[1]!.loginId = 'Not Valid';
    const fresh = await createTestDb();
    try {
      for (const file of [repeated, invalid]) {
        await expect(
          restoreExport(fresh.db, file, { adminPassword: 'a brand new password' }),
        ).rejects.toThrow(/login ID/);
      }
      const left = rowsOf<{ n: string }>(
        await fresh.db.execute(sql`select count(*)::text as n from "user"`),
      );
      expect(left[0]?.n).toBe('0');
    } finally {
      await fresh.close();
    }
  });

  it('restores an export with no songs, events or votes', async () => {
    const original = await collectExport(w.db, w.band, w.clock.now());
    const bare = {
      ...original,
      songs: [],
      songSheets: [],
      events: [],
      setlistItems: [],
      votes: [],
      playlistItems: [],
    };
    const fresh = await createTestDb();
    try {
      const summary = await restoreExport(fresh.db, bare, {
        adminPassword: 'a brand new password',
      });
      expect(summary).toMatchObject({ songs: 0, events: 0, setlistItems: 0, votes: 0 });
    } finally {
      await fresh.close();
    }
  });
});

describe('CSV edge cases', () => {
  it('counts repeated plays, keeps the latest key and skips orphaned rows', async () => {
    const data = await collectExport(w.db, w.band, w.clock.now());
    const hotel = data.songs.find((s) => s.title === 'Hotel California')!;
    const gig = data.events.find((e) => e.name === 'Summer gig')!;
    const later = {
      ...gig,
      id: '11111111-1111-4111-8111-111111111111',
      startsAt: '2026-01-20T19:00:00.000Z',
    };
    const earlier = {
      ...gig,
      id: '22222222-2222-4222-8222-222222222222',
      startsAt: '2025-12-01T19:00:00.000Z',
    };
    const base = data.setlistItems.find((i) => i.songId === hotel.id)!;
    const copy = (id: string, eventId: string, actualKey: string | null) => ({
      ...base,
      id,
      eventId,
      actualKey,
    });
    const crafted = {
      ...data,
      events: [...data.events, later, earlier],
      setlistItems: [
        ...data.setlistItems,
        copy('33333333-3333-4333-8333-333333333333', later.id, 'C'),
        copy('44444444-4444-4444-8444-444444444444', earlier.id, 'A'),
        copy('55555555-5555-4555-8555-555555555555', '66666666-6666-4666-8666-666666666666', 'Z'),
      ],
    };
    const row = toCsv(crafted, 'songs')
      .split('\r\n')
      .find((l) => l.startsWith('Hotel California'));
    expect(row).toMatch(/,3,2026-01-20T19:00:00.000Z,C,0:06:30$/);
    // The orphaned item has no event, so it cannot appear in the performances list either.
    expect(toCsv(crafted, 'performances')).not.toContain(',Z,');
    // A song missing from the list still produces a row with blank names.
    const lonely = { ...crafted, songs: crafted.songs.filter((s) => s.id !== hotel.id) };
    expect(toCsv(lonely, 'performances')).toContain('Summer gig');
  });
});
