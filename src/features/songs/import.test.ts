import { desc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { activityEvents } from '@/lib/activity/schema';
import type { Actor } from '@/lib/authz';
import { rateLimits } from '@/lib/rate-limit/schema';
import { DomainError } from '@/lib/result';
import { addOtherBand, createWorld, type World } from '@/test/members';
import { checkImport, IMPORT_RATES, importSongs } from './import';
import { IMPORT_LIMITS, type ImportValues } from './import-file';
import { songs } from './schema';
import { archiveSong, createSong, getSong, listSongs } from './service';
import {
  checkImportInputSchema,
  createSongInputSchema,
  importSongsInputSchema,
  listSongsInputSchema,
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
beforeEach(async () => {
  await w.db.delete(songs);
  await w.db.delete(rateLimits);
});

const add = (actor: Actor, fields: Record<string, unknown>) =>
  createSong(w.ctx(actor), createSongInputSchema.parse(fields));
const check = (list: ImportValues[], actor: Actor | null = member) =>
  checkImport(
    w.ctx(actor),
    checkImportInputSchema.parse({ songs: list.map((values, row) => ({ row, values })) }),
  );
type Chosen = ImportValues & { seen?: string[]; repeatOk?: boolean };
const upload = (list: Chosen[], actor: Actor | null = member) =>
  importSongs(
    w.ctx(actor),
    importSongsInputSchema.parse({
      songs: list.map(({ seen = [], repeatOk = false, ...values }, row) => ({
        row,
        values,
        seen,
        repeatOk,
      })),
    }),
  );
const titles = async (actor: Actor = member) =>
  (await listSongs(w.ctx(actor), listSongsInputSchema.parse({}))).items.map((s) => s.title);
const code = (promise: Promise<unknown>) =>
  promise.then(
    () => 'ok',
    (error: unknown) => (error instanceof DomainError ? error.code : 'other'),
  );

describe('checking a list (BR-20.4, BR-20.5)', () => {
  it('judges every song and saves nothing', async () => {
    const known = await add(member, { title: 'Perfect', artist: 'Ed Sheeran' });
    const verdicts = await check([
      { title: 'Yesterday' },
      { title: 'perfect', artist: 'ed sheeran' },
      { title: 'Perfect', artist: 'Fairground Attraction' },
      { artist: 'Nobody' },
      { title: 'Yesterday' },
    ]);
    expect(verdicts.map((v) => v.status)).toEqual([
      'ready',
      'duplicate',
      'possible',
      'error',
      'duplicate',
    ]);
    expect(verdicts[1]?.matches).toEqual([
      { id: known.id, title: 'Perfect', artist: 'Ed Sheeran', archived: false, reason: 'same' },
    ]);
    expect(verdicts[4]?.repeats).toEqual([{ row: 0, reason: 'same' }]);
    expect(await titles()).toEqual(['Perfect']);
  });

  it('tells a duplicate from what only looks like one (AC-20.2)', async () => {
    await add(member, { title: 'Perfect', artist: 'Ed Sheeran' });
    for (const [song, status] of [
      [{ title: 'perfect', artist: 'ed sheeran' }, 'duplicate'],
      [{ title: 'Perfect (Live)', artist: 'Ed Sheeran' }, 'possible'],
      [{ title: 'Perfect' }, 'possible'],
      [{ title: 'Perfect', artist: 'Fairground Attraction' }, 'possible'],
      [{ title: 'Perfekt', artist: 'Ed Sheeran' }, 'possible'],
    ] as const) {
      expect((await check([song]))[0]?.status).toBe(status);
    }
  });

  it('names what is wrong per value, by the rules of the add-song form', async () => {
    const [verdict] = await check([
      {
        title: 'x'.repeat(201),
        preferredKey: 'H',
        tags: Array.from({ length: 11 }, (_, n) => `t${n}`).join(';'),
        chordUrl: 'javascript:alert(1)',
        duration: '3:75',
        notes: 'n'.repeat(4001),
      },
    ]);
    expect(verdict?.status).toBe('error');
    expect(Object.keys(verdict?.errors ?? {}).sort()).toEqual([
      'chordUrl',
      'duration',
      'notes',
      'preferredKey',
      'tags',
      'title',
    ]);
    expect((await check([{ title: '  ' }]))[0]?.errors.title).toBe('This song has no title.');
  });

  it('does not call a song a repeat of a line that cannot be added', async () => {
    const verdicts = await check([{ title: 'Hello', duration: 'x' }, { title: 'Hello' }]);
    expect(verdicts.map((v) => v.status)).toEqual(['error', 'ready']);
  });

  it('finds archived songs and says so', async () => {
    const { id } = await add(member, { title: 'Old one' });
    await archiveSong(w.ctx(w.admin), { id });
    expect((await check([{ title: 'Old one' }]))[0]).toMatchObject({
      status: 'duplicate',
      matches: [{ id, archived: true }],
    });
  });

  it('shows a limited number of look-alikes, the newest first', async () => {
    for (let n = 0; n < IMPORT_LIMITS.matches + 2; n += 1) {
      w.clock.advance(1000);
      await add(member, { title: 'Intro', artist: `Band ${n}`, confirmNotDuplicate: true });
    }
    const [verdict] = await check([{ title: 'Intro' }]);
    expect(verdict?.matches).toHaveLength(IMPORT_LIMITS.matches);
    expect(verdict?.matches[0]?.artist).toBe(`Band ${IMPORT_LIMITS.matches + 1}`);
  });

  it('never shows another band’s songs', async () => {
    await add(otherBand, { title: 'Secret song' });
    expect((await check([{ title: 'Secret song' }]))[0]).toMatchObject({
      status: 'ready',
      matches: [],
    });
  });
});

describe('adding the chosen songs (BR-20.6, BR-20.7)', () => {
  it('stores every value, as the member who uploaded, in the order of the list', async () => {
    const result = await upload([
      {
        title: ' First ',
        artist: 'A',
        preferredKey: 'f# minor',
        genre: 'Rock',
        tags: 'Slow; love',
        chordUrl: 'www.example.com/a',
        notes: 'one\r\ntwo',
        duration: '3:45',
      },
      { title: 'केसरिया' },
      { title: 'Third' },
    ]);
    expect(result.skipped).toEqual([]);
    expect(result.added.map((a) => a.row)).toEqual([0, 1, 2]);
    expect(await titles()).toEqual(['First', 'केसरिया', 'Third']);
    const song = await getSong(w.ctx(member), { id: result.added[0]?.id ?? '' });
    expect(song).toMatchObject({
      title: 'First',
      artist: 'A',
      preferredKey: 'F#m',
      genre: 'Rock',
      tags: ['slow', 'love'],
      chordUrl: 'https://www.example.com/a',
      notes: 'one\ntwo',
      durationSeconds: 225,
      createdByName: 'Bo',
      externalSource: null,
    });
  });

  it('writes one line in the activity log, and none when nothing was added', async () => {
    const latest = () =>
      w.db
        .select()
        .from(activityEvents)
        .where(eq(activityEvents.verb, 'song.bulk_added'))
        .orderBy(desc(activityEvents.createdAt));
    const before = (await latest()).length;
    await upload([{ title: 'One' }, { title: 'Two' }]);
    await upload([{ title: 'One' }]);
    const entries = await latest();
    expect(entries).toHaveLength(before + 1);
    expect(entries.map((e) => e.summary)).toContain('Bo added 2 songs by bulk upload');
  });

  it('leaves out a song that somebody added since the check', async () => {
    const other = await add(w.admin, { title: 'Hello', artist: 'Adele' });
    const result = await upload([{ title: 'Hello', artist: 'Adele' }, { title: 'New' }]);
    expect(result.added.map((a) => a.row)).toEqual([1]);
    expect(result.skipped).toMatchObject([
      { row: 0, status: 'duplicate', matches: [{ id: other.id }] },
    ]);
  });

  it('adds a look-alike the member saw and chose, but not a newer one', async () => {
    const seen = await add(member, { title: 'Hello', artist: 'Adele' });
    const song = { title: 'Hello', artist: 'Lionel Richie', seen: [seen.id] };
    expect((await upload([song])).added).toHaveLength(1);
    // The same request once more, for example because its answer was lost.
    expect(await upload([song])).toMatchObject({ added: [], skipped: [{ status: 'duplicate' }] });
    expect(await titles()).toHaveLength(2);
  });

  it('adds a song twice only when the member was told that it is in the list twice', async () => {
    const twice = await upload([{ title: 'Hello' }, { title: 'Hello' }]);
    expect(twice).toMatchObject({ added: [{ row: 0 }], skipped: [{ row: 1 }] });
    await w.db.delete(songs);
    const wanted = await upload([{ title: 'Hello' }, { title: 'Hello', repeatOk: true }]);
    expect(wanted.added).toHaveLength(2);
  });

  it('checks every value again and never takes the browser’s word', async () => {
    const result = await upload([
      { title: 'Bad link', chordUrl: 'javascript:alert(1)' },
      { title: '' },
      { title: 'Good' },
    ]);
    expect(result.added.map((a) => a.row)).toEqual([2]);
    expect(result.skipped.map((s) => s.status)).toEqual(['error', 'error']);
  });

  it('adds to the caller’s band only', async () => {
    await upload([{ title: 'Ours' }]);
    expect(await titles(otherBand)).toEqual([]);
  });

  it('takes a full list, and two at once do not add the same songs twice', async () => {
    const list = Array.from({ length: IMPORT_LIMITS.rows }, (_, n) => ({
      title: `Title ${n}`,
      notes: 'it\'s; "quoted" -- \'); drop table songs;',
    }));
    const [a, b] = await Promise.all([upload(list), upload(list, w.admin)]);
    expect(a.added.length + b.added.length).toBe(IMPORT_LIMITS.rows);
    expect(a.skipped.length + b.skipped.length).toBe(IMPORT_LIMITS.rows);
    expect(await w.db.$count(songs)).toBe(IMPORT_LIMITS.rows);
  });
});

describe('who may, how often, and what is accepted (BR-20.9)', () => {
  it('needs a signed-in member', async () => {
    expect(await code(check([{ title: 'A' }], null))).toBe('UNAUTHENTICATED');
    expect(await code(upload([{ title: 'A' }], null))).toBe('UNAUTHENTICATED');
    expect(await w.db.$count(songs)).toBe(0);
  });

  it('limits how often one member can ask, without holding up the others', async () => {
    for (let n = 0; n < IMPORT_RATES.run.max; n += 1) await upload([{ title: `Song ${n * 7}` }]);
    expect(await code(upload([{ title: 'One too many' }]))).toBe('RATE_LIMITED');
    expect(await code(upload([{ title: 'By the admin' }], w.admin))).toBe('ok');
    for (let n = 0; n < IMPORT_RATES.check.max; n += 1) await check([{ title: 'A' }]);
    expect(await code(check([{ title: 'A' }]))).toBe('RATE_LIMITED');
  });

  it('refuses requests of the wrong shape', () => {
    const song = { row: 0, values: { title: 'A' }, seen: [], repeatOk: false };
    const accepts = (value: unknown) => importSongsInputSchema.safeParse(value).success;
    expect(accepts({ songs: [song] })).toBe(true);
    for (const bad of [
      null,
      'x',
      {},
      { songs: [] },
      { songs: [song, song] },
      { songs: [{ ...song, row: -1 }] },
      { songs: [{ ...song, row: 1.5 }] },
      { songs: [{ ...song, values: { title: 5 } }] },
      { songs: [{ ...song, values: null }] },
      { songs: [{ ...song, seen: ['not-an-id'] }] },
      { songs: [{ ...song, seen: undefined }] },
      { songs: Array.from({ length: IMPORT_LIMITS.rows + 1 }, (_, row) => ({ ...song, row })) },
    ]) {
      expect(accepts(bad)).toBe(false);
    }
    expect(checkImportInputSchema.safeParse({ songs: [song, song] }).success).toBe(false);
  });

  it('drops whatever else is sent along', async () => {
    const parsed = importSongsInputSchema.parse({
      songs: [
        {
          row: 0,
          seen: [],
          repeatOk: false,
          values: { title: 'A', bandId: otherBand.bandId, createdBy: 'x', externalId: 'y' },
        },
      ],
    });
    expect(parsed.songs[0]?.values).toEqual({ title: 'A' });
  });
});
