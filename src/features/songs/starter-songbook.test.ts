import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { activityEvents } from '@/lib/activity/schema';
import type { Actor } from '@/lib/authz';
import { DomainError } from '@/lib/result';
import { addOtherBand, createWorld, type World } from '@/test/members';
import { songs } from './schema';
import {
  addStarterSongbook,
  archiveSong,
  createSong,
  listSongs,
  matchDuplicates,
  type SongKeyRow,
} from './service';
import { STARTER_SONGBOOK_NAME, STARTER_SONGS, type StarterSong } from './starter-songbook';
import { createSongInputSchema, listSongsInputSchema } from './validation';

describe('the starter list itself (BR-03.12)', () => {
  it('has a name and a useful number of songs', () => {
    expect(STARTER_SONGBOOK_NAME).toBeTruthy();
    expect(STARTER_SONGS.length).toBeGreaterThanOrEqual(50);
  });

  it.each(STARTER_SONGS.map((s) => [s.title, s] as const))(
    '%s passes the normal song rules',
    (_title, song) => {
      const parsed = createSongInputSchema.safeParse(song);
      expect(parsed.success).toBe(true);
      // Nothing is silently changed or dropped on the way in.
      expect(parsed.data).toMatchObject({
        title: song.title,
        tags: song.tags ?? [],
        ...(song.artist ? { artist: song.artist } : {}),
        ...(song.chordUrl ? { chordUrl: song.chordUrl } : {}),
        ...(song.preferredKey ? { preferredKey: song.preferredKey } : {}),
      });
    },
  );

  it('holds every song once: no entry is a duplicate of another by the Songbook rule', () => {
    const rows: SongKeyRow[] = STARTER_SONGS.map((s, i) => ({
      id: String(i),
      title: s.title,
      artist: s.artist ?? null,
      archivedAt: null,
    }));
    const clashes = STARTER_SONGS.flatMap((song, i) =>
      matchDuplicates(rows, song, String(i)).map((other) => `${song.title} = ${other.title}`),
    );
    expect(clashes).toEqual([]);
  });

  it('contains only public https links and nothing private', () => {
    const allowedHosts = [
      'tabs.ultimate-guitar.com',
      'musicguitarstation.blogspot.com',
      'yoochords.blogspot.com',
      'indianguitartabs.com',
    ];
    const text = JSON.stringify(STARTER_SONGS);
    const links = text.match(/https?:\/\/[^\s"\\]+/g) ?? [];
    expect(links.length).toBeGreaterThan(40);
    for (const link of links) {
      const url = new URL(link);
      expect(url.protocol).toBe('https:');
      expect(allowedHosts).toContain(url.hostname);
    }
    expect(text).not.toMatch(/sharepoint|docx|@[a-z0-9-]+\.[a-z]{2,}/i);
  });

  it('tags every medley, and only medleys join titles with " x "', () => {
    for (const song of STARTER_SONGS) {
      const isMedley = / x /.test(song.title) || /medley/i.test(song.title);
      expect(song.tags?.includes('medley') ?? false).toBe(isMedley);
    }
  });
});

describe('adding the starter songbook (BR-03.12)', () => {
  let w: World;
  let member: Actor;
  beforeEach(async () => {
    w = await createWorld();
    member = await w.addMember('bob@example.com', 'Bo');
  });
  afterEach(async () => {
    await w.close();
  });

  const titles = async (actor: Actor) =>
    (
      await listSongs(
        w.ctx(actor),
        listSongsInputSchema.parse({ includeArchived: 'true', pageSize: 100 }),
      )
    ).items.map((s) => s.title);

  const code = (promise: Promise<unknown>) =>
    promise.then(
      () => 'ok',
      (e: unknown) => (e instanceof DomainError ? e.code : 'other'),
    );

  it('adds the whole list once, as the admin, and nothing the second time', async () => {
    const first = await addStarterSongbook(w.ctx(w.admin));
    expect(first).toEqual({ added: STARTER_SONGS.length, skipped: 0 });

    const rows = await w.db.select().from(songs).where(eq(songs.bandId, w.band));
    expect(rows).toHaveLength(STARTER_SONGS.length);
    expect(rows.every((r) => r.createdBy === w.admin.userId)).toBe(true);
    // What was stored is what the list says.
    const deewangi = rows.find((r) => r.title === 'Deewangi Deewangi');
    expect(deewangi).toMatchObject({
      artist: 'Shaan',
      preferredKey: 'A',
      chordUrl: 'https://tabs.ultimate-guitar.com/tab/shaan/deewangi-deewangi-chords-3413330',
      normalizedTitle: 'deewangi deewangi',
    });
    expect(rows.find((r) => r.title === 'Khairiyat x Gehra Hua')?.tags).toEqual(['medley']);
    // Every member sees them, in the order of the list.
    expect((await titles(member)).slice(0, 3)).toEqual(
      STARTER_SONGS.slice(0, 3).map((s) => s.title),
    );

    const second = await addStarterSongbook(w.ctx(w.admin));
    expect(second).toEqual({ added: 0, skipped: STARTER_SONGS.length });
    expect(await w.db.select().from(songs).where(eq(songs.bandId, w.band))).toHaveLength(
      STARTER_SONGS.length,
    );

    // One line in the activity log for the whole list, none for the empty second run.
    const log = await w.db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.verb, 'song.starter_added'));
    expect(log.map((r) => r.summary)).toEqual([
      `Ada Admin added the starter songbook (${STARTER_SONGS.length} songs)`,
    ]);
  }, 30000);

  it('skips songs the band already has, including archived ones and other spellings', async () => {
    const list: StarterSong[] = [
      { title: 'Gerua' },
      { title: 'Roobaroo', artist: 'A. R. Rahman' },
      { title: 'Bin Tere' },
      { title: 'Hairat' },
    ];
    await createSong(w.ctx(member), createSongInputSchema.parse({ title: 'gerua (Live)' }));
    const archived = await createSong(
      w.ctx(member),
      createSongInputSchema.parse({ title: 'Roobaroo' }),
    );
    await archiveSong(w.ctx(w.admin), { id: archived.id });

    expect(await addStarterSongbook(w.ctx(w.admin), list)).toEqual({ added: 2, skipped: 2 });
    expect((await titles(member)).sort()).toEqual([
      'Bin Tere',
      'Hairat',
      'Roobaroo',
      'gerua (Live)',
    ]);
  });

  it('adds a song only once even if a list repeats it', async () => {
    const list: StarterSong[] = [{ title: 'Twice' }, { title: 'twice' }, { title: 'Twice (Live)' }];
    expect(await addStarterSongbook(w.ctx(w.admin), list)).toEqual({ added: 1, skipped: 2 });
  });

  it('is for admins only and changes nothing for anyone else', async () => {
    expect(await code(addStarterSongbook(w.ctx(member)))).toBe('FORBIDDEN');
    expect(await code(addStarterSongbook(w.ctx(null)))).toBe('UNAUTHENTICATED');
    expect(await w.db.select().from(songs)).toHaveLength(0);
  });

  it('adds to the caller’s band only', async () => {
    const other = await addOtherBand(w);
    await addStarterSongbook(w.ctx(other), [{ title: 'Theirs' }]);
    await addStarterSongbook(w.ctx(w.admin), [{ title: 'Ours' }]);
    expect(await titles(w.admin)).toEqual(['Ours']);
    expect(await titles(other)).toEqual(['Theirs']);
  });

  it('adds nothing at all when one entry of a list is invalid', async () => {
    const list = [{ title: 'Fine' }, { title: 'Bad link', chordUrl: 'javascript:alert(1)' }];
    await expect(addStarterSongbook(w.ctx(w.admin), list)).rejects.toBeDefined();
    expect(await w.db.select().from(songs)).toHaveLength(0);
  });
});
