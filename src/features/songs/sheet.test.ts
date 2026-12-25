import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { activityEvents } from '@/lib/activity/schema';
import type { Actor } from '@/lib/authz';
import { DomainError } from '@/lib/result';
import { addOtherBand, createWorld, type World } from '@/test/members';
import { rowsOf } from '@/test/pglite';
import { songSheets } from './schema';
import { createSong, getSong } from './service';
import { getSongSheet, saveSongSheet, songIdsWithSheets } from './sheet';
import { createSongInputSchema, saveSongSheetInputSchema } from './validation';

let w: World;
let member: Actor;
let otherBand: Actor;

beforeAll(async () => {
  w = await createWorld();
  member = await w.addMember('bob@example.com', 'Bo');
  otherBand = await addOtherBand(w);
});
afterAll(async () => {
  await w.close();
});

const newSong = async (actor: Actor, title: string, extra: Record<string, unknown> = {}) =>
  createSong(w.ctx(actor), createSongInputSchema.parse({ title, ...extra }));
const input = (songId: string, fields: Record<string, unknown>) =>
  saveSongSheetInputSchema.parse({ songId, ...fields });
const code = (promise: Promise<unknown>) =>
  promise.then(
    () => 'ok',
    (e: unknown) => (e instanceof DomainError ? e.code : 'other'),
  );

const MEDLEY = ['# Dus Bahane', 'Am  G  F  E', '', '# Ek Pal Ka Jeena', 'Am  G'].join('\n');

describe('chord sheets (FR-18)', () => {
  it('a song starts without a sheet', async () => {
    const song = await newSong(member, 'No Sheet Yet', { artist: 'Someone', preferredKey: 'G' });
    expect(await getSongSheet(w.ctx(member), { songId: song.id })).toEqual({
      song: {
        id: song.id,
        title: 'No Sheet Yet',
        artist: 'Someone',
        preferredKey: 'G',
        durationSeconds: null,
        archived: false,
      },
      sheet: null,
    });
    expect((await getSong(w.ctx(member), { id: song.id })).hasSheet).toBe(false);
  });

  it('saves a sheet with its details, and any member can replace it (BR-18.1, BR-18.2)', async () => {
    const song = await newSong(member, 'Medley One');
    expect(
      await saveSongSheet(
        w.ctx(member),
        input(song.id, { body: MEDLEY, key: 'Am', capo: '2', tempo: '96', note: 'Bass starts' }),
      ),
    ).toEqual({ saved: true });

    const first = await getSongSheet(w.ctx(w.admin), { songId: song.id });
    expect(first.sheet).toMatchObject({
      body: MEDLEY,
      key: 'Am',
      capo: 2,
      tempo: 96,
      note: 'Bass starts',
      updatedByName: 'Bo',
    });
    expect((await getSong(w.ctx(member), { id: song.id })).hasSheet).toBe(true);

    w.clock.advance(60_000);
    // The whole sheet is replaced: details left empty are cleared.
    await saveSongSheet(w.ctx(w.admin), input(song.id, { body: 'G  D  Em  C' }));
    const second = await getSongSheet(w.ctx(member), { songId: song.id });
    expect(second.sheet).toMatchObject({
      body: 'G  D  Em  C',
      key: null,
      capo: null,
      tempo: null,
      note: null,
      updatedByName: 'Ada Admin',
    });
    expect(second.sheet!.updatedAt.getTime()).toBeGreaterThan(first.sheet!.updatedAt.getTime());
    // Still one row; the first author is kept as its creator.
    const rows = await w.db.select().from(songSheets).where(eq(songSheets.songId, song.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ createdBy: member.userId, updatedBy: w.admin.userId });
  });

  it('stores "no capo" as nothing, whether left empty or set to 0', async () => {
    const song = await newSong(member, 'Capo Song');
    await saveSongSheet(w.ctx(member), input(song.id, { body: 'C', capo: '0' }));
    expect((await getSongSheet(w.ctx(member), { songId: song.id })).sheet?.capo).toBeNull();
  });

  it('removes the sheet when it is saved empty, and logs each change once (BR-18.5)', async () => {
    const song = await newSong(member, 'Short Lived');
    await saveSongSheet(w.ctx(member), input(song.id, { body: 'Am' }));
    expect(await saveSongSheet(w.ctx(member), input(song.id, { body: '  \n ' }))).toEqual({
      saved: false,
    });
    expect((await getSongSheet(w.ctx(member), { songId: song.id })).sheet).toBeNull();
    expect((await getSong(w.ctx(member), { id: song.id })).hasSheet).toBe(false);
    // Emptying a sheet that does not exist is not an event.
    await saveSongSheet(w.ctx(member), input(song.id, { body: '' }));

    const log = await w.db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.entityId, song.id));
    expect(log.filter((r) => r.verb.startsWith('song.sheet')).map((r) => r.summary)).toEqual([
      'Bo saved the chord sheet of Short Lived',
      'Bo removed the chord sheet of Short Lived',
    ]);
  });

  it('stores the text normalised and never as markup', async () => {
    const song = await newSong(member, 'Pasted');
    await saveSongSheet(
      w.ctx(member),
      input(song.id, { body: '\r\n<script>alert(1)</script>\r\n\tAm\t G   \r\n\r\n' }),
    );
    expect((await getSongSheet(w.ctx(member), { songId: song.id })).sheet?.body).toBe(
      '<script>alert(1)</script>\n    Am     G',
    );
  });

  it('keeps bands apart and requires a signed-in member (NFR-07)', async () => {
    const song = await newSong(member, 'Private Sheet');
    await saveSongSheet(w.ctx(member), input(song.id, { body: 'Am' }));

    expect(await code(getSongSheet(w.ctx(otherBand), { songId: song.id }))).toBe('NOT_FOUND');
    expect(await code(saveSongSheet(w.ctx(otherBand), input(song.id, { body: 'X' })))).toBe(
      'NOT_FOUND',
    );
    expect(await code(getSongSheet(w.ctx(null), { songId: song.id }))).toBe('UNAUTHENTICATED');
    expect(await code(saveSongSheet(w.ctx(null), input(song.id, { body: 'X' })))).toBe(
      'UNAUTHENTICATED',
    );
    expect((await getSongSheet(w.ctx(member), { songId: song.id })).sheet?.body).toBe('Am');

    expect(await songIdsWithSheets(w.db, otherBand.bandId, [song.id])).toEqual(new Set());
    expect(await songIdsWithSheets(w.db, w.band, [song.id, song.id])).toEqual(new Set([song.id]));
    expect(await songIdsWithSheets(w.db, w.band, [])).toEqual(new Set());
    expect(
      await code(getSongSheet(w.ctx(member), { songId: '00000000-0000-0000-0000-000000000000' })),
    ).toBe('NOT_FOUND');
  });
});

describe('sheet input rules (BR-18.3, BR-18.4)', () => {
  const songId = '00000000-0000-0000-0000-000000000000';
  const issues = (fields: Record<string, unknown>) => {
    const result = saveSongSheetInputSchema.safeParse({ songId, body: 'Am', ...fields });
    return result.success ? [] : [...new Set(result.error.issues.map((i) => String(i.path[0])))];
  };

  it('accepts a bare sheet and blank details', () => {
    expect(
      saveSongSheetInputSchema.parse({
        songId,
        body: 'Am',
        key: '',
        capo: '',
        tempo: '',
        note: ' ',
      }),
    ).toEqual({
      songId,
      body: 'Am',
      key: undefined,
      capo: undefined,
      tempo: undefined,
      note: undefined,
    });
  });

  it('checks the key, the capo fret and the tempo', () => {
    expect(issues({ key: 'H' })).toEqual(['key']);
    expect(issues({ key: 'F#m' })).toEqual([]);
    expect(issues({ capo: '12' })).toEqual(['capo']);
    expect(issues({ capo: '-1' })).toEqual(['capo']);
    expect(issues({ capo: '2.5' })).toEqual(['capo']);
    expect(issues({ capo: 'two' })).toEqual(['capo']);
    expect(issues({ capo: '11' })).toEqual([]);
    expect(issues({ tempo: '29' })).toEqual(['tempo']);
    expect(issues({ tempo: '301' })).toEqual(['tempo']);
    expect(issues({ tempo: '120' })).toEqual([]);
    expect(issues({ note: 'x'.repeat(201) })).toEqual(['note']);
    expect(issues({ songId: 'not-an-id' })).toEqual(['songId']);
  });

  it('limits the length after tidying up, not before', () => {
    expect(issues({ body: 'x'.repeat(20_000) })).toEqual([]);
    expect(issues({ body: 'x'.repeat(20_001) })).toEqual(['body']);
    // 20,000 characters padded with blank lines and trailing spaces still fit.
    expect(issues({ body: `\n\n${'x'.repeat(20_000)}   \n\n\n` })).toEqual([]);
    expect(issues({ body: 'x'.repeat(60_001) })).toEqual(['body']);
  });

  it('the database enforces the same limits', async () => {
    const song = await newSong(member, 'Constraint Song');
    const insert = (values: string) =>
      w.db.execute(
        `insert into song_sheets (song_id, band_id, body, capo, tempo, created_by, updated_by) values ('${song.id}', '${w.band}', ${values}, '${member.userId}', '${member.userId}')`,
      );
    await expect(insert(`'', null, null`)).rejects.toBeDefined();
    await expect(insert(`'Am', 12, null`)).rejects.toBeDefined();
    await expect(insert(`'Am', null, 20`)).rejects.toBeDefined();
    await expect(insert(`'Am', 3, 120`)).resolves.toBeDefined();
    // One sheet per song.
    await expect(insert(`'Am', null, null`)).rejects.toBeDefined();
    // A sheet cannot point at a song of another band.
    await expect(
      w.db.execute(
        `insert into song_sheets (song_id, band_id, body, created_by, updated_by) values ('${song.id}', '${otherBand.bandId}', 'Am', '${member.userId}', '${member.userId}')`,
      ),
    ).rejects.toBeDefined();
    const rows = rowsOf<{ n: number }>(
      await w.db.execute(`select count(*)::int as n from song_sheets where song_id = '${song.id}'`),
    );
    expect(rows[0]?.n).toBe(1);
  });
});
