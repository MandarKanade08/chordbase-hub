import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { activityEvents } from '@/lib/activity/schema';
import type { Actor } from '@/lib/authz';
import { DomainError } from '@/lib/result';
import { addOtherBand, createWorld, type World } from '@/test/members';
import { rowsOf } from '@/test/pglite';
import {
  archiveSong,
  checkDuplicates,
  createSong,
  findDuplicates,
  getSong,
  listFacets,
  listSongs,
  restoreSong,
  setSongLink,
  updateSong,
} from './service';
import {
  createSongInputSchema,
  listSongsInputSchema,
  setSongLinkInputSchema,
  updateSongInputSchema,
  type CreateSongInput,
} from './validation';

let w: World;
let member: Actor;
let otherBand: Actor;

beforeAll(async () => {
  w = await createWorld();
  member = await w.addMember('bo@example.com', 'Bo');
  otherBand = await addOtherBand(w);
});
afterAll(async () => {
  await w.close();
});

const input = (fields: Record<string, unknown>): CreateSongInput =>
  createSongInputSchema.parse(fields);
const create = (actor: Actor, fields: Record<string, unknown>) =>
  createSong(w.ctx(actor), input(fields));
const ids = (list: { items: { title: string }[] }) => list.items.map((s) => s.title);
const list = (actor: Actor, filters: Record<string, unknown> = {}) =>
  listSongs(w.ctx(actor), listSongsInputSchema.parse(filters));
const rejects = async (promise: Promise<unknown>, code: string) => {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  expect((error as DomainError).code).toBe(code);
  return error as DomainError;
};

describe('creating songs (US-03.1, AC-03.3)', () => {
  it('needs only a title, and a song has no status (ADR-0021)', async () => {
    const song = await create(member, { title: 'Wonderwall' });
    expect(song).toMatchObject({ title: 'Wonderwall', artist: null, tags: [] });
    expect(song).not.toHaveProperty('status');
    const detail = await getSong(w.ctx(member), { id: song.id });
    expect(detail.createdByName).toBe('Bo');
    expect(detail.createdAt).toEqual(w.clock.now());
  });

  it('stores every optional field, normalised tags and derived search columns', async () => {
    const song = await create(member, {
      title: 'Beyoncé Medley',
      artist: 'Beyoncé',
      chordUrl: 'https://chords.example/x',
      lyricsUrl: 'https://lyrics.example/x',
      youtubeUrl: 'https://youtu.be/x',
      spotifyUrl: 'https://open.spotify.com/track/x',
      genre: 'Pop',
      tags: 'Rock, rock , Slow',
      preferredKey: 'F#m',
      notes: 'capo 2',
      externalSource: 'musicbrainz',
      externalId: 'abc',
    });
    const detail = await getSong(w.ctx(member), { id: song.id });
    expect(detail).toMatchObject({
      tags: ['rock', 'slow'],
      preferredKey: 'F#m',
      externalSource: 'musicbrainz',
      chordUrl: 'https://chords.example/x',
      lyricsUrl: 'https://lyrics.example/x',
    });
    const raw = await w.db.execute(
      sql`select normalized_title, normalized_artist from songs where id = ${song.id}`,
    );
    expect(rowsOf(raw)[0]).toEqual({
      normalized_title: 'beyonce medley',
      normalized_artist: 'beyonce',
    });
  });

  it('records activity in the same transaction (FR-13)', async () => {
    const song = await create(member, { title: 'Activity Song', artist: 'Someone' });
    const rows = await w.db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.entityId, song.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      verb: 'song.added',
      summary: 'Bo added Activity Song (Someone)',
      bandId: w.band,
      actorId: member.userId,
    });
  });

  it('rolls the song back if activity cannot be recorded', async () => {
    const before = rowsOf<{ n: number }>(
      await w.db.execute(sql`select count(*)::int n from songs`),
    );
    const broken = { ...member, userId: 'no-such-user' };
    await expect(create(broken, { title: 'Ghost Song' })).rejects.toBeDefined();
    const after = rowsOf<{ n: number }>(await w.db.execute(sql`select count(*)::int n from songs`));
    expect(after[0]?.n).toBe(before[0]?.n);
  });
});

describe('input validation (AC-03.6)', () => {
  const issues = (fields: Record<string, unknown>) =>
    Object.keys(createSongInputSchema.safeParse(fields).error?.flatten().fieldErrors ?? {});

  it('requires a title and bounds its length', () => {
    expect(issues({ title: '' })).toContain('title');
    expect(issues({ title: '  ' })).toContain('title');
    expect(issues({ title: 'x'.repeat(201) })).toContain('title');
    expect(issues({ title: 'x'.repeat(200) })).toEqual([]);
  });

  it('accepts only http(s) links', () => {
    expect(issues({ title: 'a', chordUrl: 'javascript:alert(1)' })).toContain('chordUrl');
    expect(issues({ title: 'a', youtubeUrl: 'ftp://x.example/y' })).toContain('youtubeUrl');
    expect(issues({ title: 'a', spotifyUrl: 'not a url' })).toContain('spotifyUrl');
    expect(issues({ title: 'a', chordUrl: 'http://ok.example/x' })).toEqual([]);
    expect(issues({ title: 'a', chordUrl: '' })).toEqual([]);
  });

  it('validates keys, tag counts and lengths, genre and notes', () => {
    expect(issues({ title: 'a', preferredKey: 'H' })).toContain('preferredKey');
    expect(issues({ title: 'a', preferredKey: 'Bb' })).toEqual([]);
    expect(
      issues({ title: 'a', tags: Array.from({ length: 11 }, (_, i) => `t${i}`).join(',') }),
    ).toContain('tags');
    expect(issues({ title: 'a', tags: 'x'.repeat(31) })).toContain('tags');
    expect(issues({ title: 'a', genre: 'g'.repeat(61) })).toContain('genre');
    expect(issues({ title: 'a', notes: 'n'.repeat(4001) })).toContain('notes');
    // Unknown fields, such as the removed status, are ignored rather than stored.
    expect(createSongInputSchema.parse({ title: 'a', status: 'ready' })).not.toHaveProperty(
      'status',
    );
  });

  it('reads the "confirm" flag the way HTML forms post it', () => {
    expect(
      createSongInputSchema.parse({ title: 'a', confirmNotDuplicate: 'true' }).confirmNotDuplicate,
    ).toBe(true);
    expect(createSongInputSchema.parse({ title: 'a' }).confirmNotDuplicate).toBe(false);
  });

  it('rejects a malformed id on update', () => {
    expect(updateSongInputSchema.safeParse({ id: 'nope', title: 'a' }).success).toBe(false);
  });
});

describe('duplicate guard (BR-03.1, AC-03.1, AC-03.2)', () => {
  let perfect: string;
  beforeAll(async () => {
    perfect = (await create(member, { title: 'Perfect', artist: 'Ed Sheeran' })).id;
  });

  it('asks before creating a likely duplicate and creates nothing', async () => {
    const countBefore = (await list(member, { q: 'perfect' })).items.length;
    for (const fields of [
      { title: 'perfect', artist: 'ed sheeran' },
      { title: 'Perfect (Live)', artist: 'Ed Sheeran' },
      { title: 'Perfect' }, // artist unknown matches
    ]) {
      const error = await rejects(create(member, fields), 'CONFLICT');
      expect((error.details as { matches: { id: string }[] }).matches.map((m) => m.id)).toContain(
        perfect,
      );
    }
    expect((await list(member, { q: 'perfect' })).items).toHaveLength(countBefore);
  });

  it('lets the member add anyway when they confirm (a different version)', async () => {
    const song = await create(member, {
      title: 'Perfect',
      artist: 'Ed Sheeran',
      notes: 'acoustic arrangement',
      confirmNotDuplicate: 'true',
    });
    expect(song.id).not.toBe(perfect);
  });

  it('does not flag a different artist or title', async () => {
    expect(await checkDuplicates(w.ctx(member), { title: 'Perfect', artist: 'Beyoncé' })).toEqual(
      [],
    );
    expect(
      await checkDuplicates(w.ctx(member), { title: 'Perfect Day', artist: 'Ed Sheeran' }),
    ).toEqual([]);
    expect(await checkDuplicates(w.ctx(member), { title: '  ' })).toEqual([]);
  });

  it('also matches archived songs and flags them as archived', async () => {
    const old = await create(member, { title: 'Old Favourite', artist: 'Band X' });
    await archiveSong(w.ctx(w.admin), { id: old.id });
    const matches = await checkDuplicates(w.ctx(member), { title: 'old favourite' });
    expect(matches).toEqual([expect.objectContaining({ id: old.id, archived: true })]);
  });

  it('can exclude a song from its own check', async () => {
    const matches = await findDuplicates(w.db, w.band, { title: 'Perfect' }, perfect);
    expect(matches.map((m) => m.id)).not.toContain(perfect);
  });

  it('does not see the other band’s songs', async () => {
    await create(otherBand, { title: 'Secret Anthem' });
    expect(await checkDuplicates(w.ctx(member), { title: 'Secret Anthem' })).toEqual([]);
  });
});

describe('editing (US-03.3)', () => {
  it('replaces the editable fields and refreshes the search columns', async () => {
    const song = await create(member, {
      title: 'Draft',
      artist: 'Old Artist',
      genre: 'Rock',
      tags: 'a',
    });
    w.clock.advance(60_000);
    await updateSong(
      w.ctx(w.admin),
      updateSongInputSchema.parse({ id: song.id, title: 'Final Title', tags: 'b', notes: 'n' }),
    );
    const detail = await getSong(w.ctx(member), { id: song.id });
    expect(detail).toMatchObject({
      title: 'Final Title',
      artist: null, // cleared: the form posts every field
      genre: null,
      tags: ['b'],
      notes: 'n',
      updatedByName: 'Ada Admin',
      createdByName: 'Bo',
    });
    expect(detail.updatedAt.getTime()).toBeGreaterThan(detail.createdAt.getTime());
    expect((await list(member, { q: 'final title' })).items).toHaveLength(1);
    expect((await list(member, { q: 'draft' })).items).toHaveLength(0);
  });

  it('saves and removes the chords and the lyrics link one at a time (BR-03.8, BR-03.11)', async () => {
    const song = await create(member, {
      title: 'Link Song',
      artist: 'Someone',
      youtubeUrl: 'https://youtu.be/keep',
      notes: 'keep me',
    });
    const detail = () => getSong(w.ctx(member), { id: song.id });

    await setSongLink(w.ctx(member), {
      id: song.id,
      field: 'chordUrl',
      url: 'https://chords.example/link-song',
    });
    await setSongLink(w.ctx(w.admin), {
      id: song.id,
      field: 'lyricsUrl',
      url: 'https://lyrics.example/link-song',
    });
    // Only the named link changes; everything else about the song stays.
    expect(await detail()).toMatchObject({
      chordUrl: 'https://chords.example/link-song',
      lyricsUrl: 'https://lyrics.example/link-song',
      artist: 'Someone',
      youtubeUrl: 'https://youtu.be/keep',
      notes: 'keep me',
      updatedByName: 'Ada Admin',
    });

    await setSongLink(w.ctx(member), { id: song.id, field: 'lyricsUrl' }); // blank removes it
    expect(await detail()).toMatchObject({
      chordUrl: 'https://chords.example/link-song',
      lyricsUrl: null,
    });

    await setSongLink(w.ctx(member), { id: song.id, field: 'lyricsUrl' }); // no change, no log
    const log = await w.db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.entityId, song.id));
    expect(log.filter((r) => r.verb === 'song.updated').map((r) => r.summary)).toEqual([
      'Bo set the chords link of Link Song',
      'Ada Admin set the lyrics link of Link Song',
      'Bo removed the lyrics link of Link Song',
    ]);
  });

  it('accepts only http(s) addresses and only the two link fields', () => {
    const id = '00000000-0000-0000-0000-000000000000';
    const parse = (input: object) => setSongLinkInputSchema.safeParse({ id, ...input });
    expect(parse({ field: 'chordUrl', url: 'https://ok.example/x' }).success).toBe(true);
    expect(parse({ field: 'lyricsUrl', url: '' }).data).toMatchObject({ url: undefined });
    expect(parse({ field: 'lyricsUrl', url: 'javascript:alert(1)' }).success).toBe(false);
    expect(parse({ field: 'title', url: 'https://ok.example/x' }).success).toBe(false);
    expect(parse({ field: 'youtubeUrl', url: 'https://ok.example/x' }).success).toBe(false);
  });

  it('cannot edit or read songs of another band', async () => {
    const song = await create(member, { title: 'Private Tune' });
    await rejects(getSong(w.ctx(otherBand), { id: song.id }), 'NOT_FOUND');
    await rejects(
      updateSong(w.ctx(otherBand), updateSongInputSchema.parse({ id: song.id, title: 'Hacked' })),
      'NOT_FOUND',
    );
    await rejects(
      setSongLink(w.ctx(otherBand), {
        id: song.id,
        field: 'chordUrl',
        url: 'https://evil.example/x',
      }),
      'NOT_FOUND',
    );
    await rejects(archiveSong(w.ctx(otherBand), { id: song.id }), 'NOT_FOUND');
    expect((await getSong(w.ctx(member), { id: song.id })).title).toBe('Private Tune');
  });

  it('reports an unknown song id', async () => {
    await rejects(
      getSong(w.ctx(member), { id: '00000000-0000-0000-0000-000000000000' }),
      'NOT_FOUND',
    );
  });
});

describe('archiving (BR-03.2, AC-03.4)', () => {
  it('is admin-only, hides the song from default lists and restores it unchanged', async () => {
    const song = await create(member, { title: 'Archive Me', preferredKey: 'G' });
    await rejects(archiveSong(w.ctx(member), { id: song.id }), 'FORBIDDEN');
    await rejects(restoreSong(w.ctx(member), { id: song.id }), 'FORBIDDEN');

    await archiveSong(w.ctx(w.admin), { id: song.id });
    await archiveSong(w.ctx(w.admin), { id: song.id }); // idempotent
    expect(ids(await list(member, { q: 'archive me' }))).toEqual([]);
    expect(ids(await list(member, { q: 'archive me', includeArchived: 'true' }))).toEqual([
      'Archive Me',
    ]);
    expect((await getSong(w.ctx(member), { id: song.id })).archived).toBe(true);

    await restoreSong(w.ctx(w.admin), { id: song.id });
    await restoreSong(w.ctx(w.admin), { id: song.id });
    const restored = await getSong(w.ctx(member), { id: song.id });
    expect(restored).toMatchObject({ archived: false, preferredKey: 'G', archivedAt: null });
  });
});

describe('list rows', () => {
  it('carry the song links, so a row can open the chords without the song page', async () => {
    await create(member, {
      title: 'Row Links Song',
      artist: 'Link Artist',
      chordUrl: 'https://chords.test/row-links',
      youtubeUrl: 'https://video.test/row-links',
    });
    const row = (await list(member, { q: 'row links song' })).items[0];
    expect(row).toMatchObject({
      title: 'Row Links Song',
      chordUrl: 'https://chords.test/row-links',
      youtubeUrl: 'https://video.test/row-links',
      spotifyUrl: null,
    });
  });
});

describe('searching and filtering (BR-03.5, BR-03.6)', () => {
  beforeAll(async () => {
    await create(member, {
      title: 'Hotel California',
      artist: 'Eagles',
      genre: 'Rock',
      tags: 'classic, slow',
    });
    await create(member, {
      title: 'Zombie',
      artist: 'The Cranberries',
      genre: 'rock',
      tags: 'loud',
    });
    await create(member, { title: 'Señorita', artist: 'Shawn Mendes', genre: 'Pop' });
    await create(member, { title: '100% Pure_Love', artist: 'Crystal Waters' });
  });

  it('matches case- and accent-insensitively, as substrings of title and artist', async () => {
    expect(ids(await list(member, { q: 'HOTEL' }))).toEqual(['Hotel California']);
    expect(ids(await list(member, { q: 'senorita' }))).toEqual(['Señorita']);
    expect(ids(await list(member, { q: 'cranber' }))).toEqual(['Zombie']);
    expect(ids(await list(member, { q: 'eagles california' }))).toEqual(['Hotel California']);
    expect(ids(await list(member, { q: 'eagles zombie' }))).toEqual([]);
    expect(ids(await list(member, { q: 'cranberries' }))).toEqual(['Zombie']);
  });

  it('ignores punctuation-only queries and matches wildcard characters literally', async () => {
    const everything = ids(await list(member, {}));
    expect(ids(await list(member, { q: '%' }))).toEqual(everything);
    expect(ids(await list(member, { q: ' _ ' }))).toEqual(everything);
    expect(ids(await list(member, { q: 'pure_love' }))).toEqual(['100% Pure_Love']);
    expect(ids(await list(member, { q: 'pure%love' }))).toEqual(['100% Pure_Love']);
    expect(ids(await list(member, { q: 'pure x love' }))).toEqual([]);
  });

  it('filters by genre (case-insensitive) and tag', async () => {
    expect(ids(await list(member, { genre: 'ROCK' })).sort()).toEqual([
      'Hotel California',
      'Zombie',
    ]);
    expect(ids(await list(member, { tag: 'Classic' }))).toEqual(['Hotel California']);
    expect(ids(await list(member, { genre: 'rock', tag: 'loud' }))).toEqual(['Zombie']);
  });

  it('sorts by recently added and by title, and breaks ties stably', async () => {
    const byTitle = ids(await list(member, { sort: 'title' }));
    expect(byTitle).toEqual([...byTitle].sort((a, b) => a.localeCompare(b, 'en')));
    w.clock.advance(1000);
    await create(member, { title: 'Newest Entry' });
    expect(ids(await list(member, { sort: 'recent' }))[0]).toBe('Newest Entry');
  });

  it('pages through results', async () => {
    const all = await list(member, { sort: 'title', pageSize: 100 });
    const first = await listSongs(
      w.ctx(member),
      listSongsInputSchema.parse({ sort: 'title', pageSize: 3 }),
    );
    const second = await listSongs(
      w.ctx(member),
      listSongsInputSchema.parse({ sort: 'title', pageSize: 3, page: 2 }),
    );
    expect(first.items).toHaveLength(3);
    expect(first.hasNext).toBe(all.items.length > 3);
    expect(second.items.map((s) => s.id)).toEqual(all.items.slice(3, 6).map((s) => s.id));
    expect(all.hasNext).toBe(false);
  });

  it('degrades bad URL parameters to defaults instead of failing', () => {
    expect(
      listSongsInputSchema.parse({
        status: 'bogus',
        sort: 'nope',
        page: 'x',
        includeArchived: 'maybe',
      }),
    ).toMatchObject({ q: '', sort: 'recent', page: 1, includeArchived: false });
    // The old status filter is gone: an old bookmark with ?status=ready simply lists everything.
    expect(listSongsInputSchema.parse({ status: 'ready' })).not.toHaveProperty('status');
  });

  it('lists distinct genres and tags of the band only', async () => {
    const facets = await listFacets(w.ctx(member));
    expect(facets.genres).toEqual(expect.arrayContaining(['rock', 'pop']));
    expect(facets.genres.filter((g) => g === 'rock')).toHaveLength(1);
    expect(facets.tags).toEqual(expect.arrayContaining(['classic', 'slow', 'loud']));
    await create(otherBand, { title: 'Elsewhere', genre: 'Polka', tags: 'accordion' });
    const again = await listFacets(w.ctx(member));
    expect(again.genres).not.toContain('polka');
    expect(again.tags).not.toContain('accordion');
    expect(await listFacets(w.ctx(otherBand))).toEqual({ genres: ['polka'], tags: ['accordion'] });
  });

  it('keeps the other band’s songs out of every list', async () => {
    expect(ids(await list(member, { q: 'secret anthem', includeArchived: 'true' }))).toEqual([]);
    expect(ids(await list(otherBand))).toEqual(expect.arrayContaining(['Secret Anthem']));
    expect(ids(await list(otherBand))).not.toContain('Zombie');
  });
});

describe('corner cases found in review', () => {
  it('asks before adding a second song whose title is only punctuation or a bracket (BR-03.1)', async () => {
    await create(member, { title: '(Untitled)' });
    await rejects(create(member, { title: ' (untitled) ' }), 'CONFLICT');
    await create(member, { title: '!!!' });
    await rejects(create(member, { title: '!!!' }), 'CONFLICT');
    // Different such titles are different songs.
    await expect(create(member, { title: '???' })).resolves.toBeDefined();
  });

  it('accepts only addresses a browser opens as http(s) (AC-03.6)', () => {
    const issues = (chordUrl: string) =>
      createSongInputSchema.safeParse({ title: 'x', chordUrl }).success;
    expect(issues('https://example.com/a')).toBe(true);
    expect(issues('HTTP://example.com')).toBe(true);
    expect(issues('https:example.com')).toBe(false);
    expect(issues('https:/example.com')).toBe(false);
    expect(issues('javascript:alert(1)')).toBe(false);
    expect(issues('//example.com')).toBe(false);
  });
});

describe('song length (BR-03.13)', () => {
  it('reads what a member types into whole seconds, and keeps "not known" as null', async () => {
    const timed = await create(member, { title: 'Timed Song', duration: '3:45' });
    expect((await getSong(w.ctx(member), { id: timed.id })).durationSeconds).toBe(225);
    const untimed = await create(member, { title: 'Untimed Song', duration: '  ' });
    expect((await getSong(w.ctx(member), { id: untimed.id })).durationSeconds).toBeNull();
    // A bare number is minutes; seconds given as a number (an online result) are taken as they are.
    expect(input({ title: 'x', duration: '4' }).duration).toBe(240);
    expect(input({ title: 'x', duration: 258 }).duration).toBe(258);
    expect(input({ title: 'x', duration: '1:02:03' }).duration).toBe(3723);
    expect(input({ title: 'x' }).duration).toBeUndefined();
  });

  it('refuses a length that is not one, with a message on the field', () => {
    for (const bad of ['abc', '3:75', '0', '0:00', '121:00', '-2', '3.5', 0, 7201, 12.5]) {
      const result = createSongInputSchema.safeParse({ title: 'x', duration: bad });
      expect(result.success, String(bad)).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.path).toEqual(['duration']);
        expect(result.error.issues[0]?.message).toMatch(/minutes and seconds/);
      }
    }
  });

  it('is changed and cleared by the edit form, and left alone when only a link is saved', async () => {
    const song = await create(member, { title: 'Length Changes', duration: '2:00' });
    const edit = (fields: Record<string, unknown>) =>
      updateSong(
        w.ctx(member),
        updateSongInputSchema.parse({ id: song.id, title: 'Length Changes', ...fields }),
      );
    await edit({ duration: '2:30' });
    expect((await getSong(w.ctx(member), { id: song.id })).durationSeconds).toBe(150);
    await setSongLink(
      w.ctx(member),
      setSongLinkInputSchema.parse({
        id: song.id,
        field: 'chordUrl',
        url: 'https://example.com/c',
      }),
    );
    expect((await getSong(w.ctx(member), { id: song.id })).durationSeconds).toBe(150);
    await edit({ duration: '' });
    expect((await getSong(w.ctx(member), { id: song.id })).durationSeconds).toBeNull();
  });

  it('cannot be stored out of range, whatever the code above does', async () => {
    const song = await create(member, { title: 'Constraint Check' });
    for (const bad of [0, -1, 7201]) {
      await expect(
        w.db.execute(sql`update songs set duration_seconds = ${bad} where id = ${song.id}`),
      ).rejects.toThrow();
    }
    await w.db.execute(sql`update songs set duration_seconds = 7200 where id = ${song.id}`);
    expect((await getSong(w.ctx(member), { id: song.id })).durationSeconds).toBe(7200);
  });
});
