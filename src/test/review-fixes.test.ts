import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { archiveEvent, createEvent, getEvent, setEventStatus } from '@/features/events/service';
import {
  addSetlistItem,
  removeSetlistItem,
  reorderSetlist,
  updateSetlistItem,
} from '@/features/events/setlist';
import { createEventInputSchema } from '@/features/events/validation';
import { checkSignIn, createResetLink, redeemReset } from '@/features/members/service';
import { createSong } from '@/features/songs/service';
import { createSongInputSchema } from '@/features/songs/validation';
import { checkCredentialPassword } from '@/lib/auth/accounts';
import type { Actor } from '@/lib/authz';
import { collectExport } from '@/lib/backup/export';
import { parseExport, restoreExport } from '@/lib/backup/restore';
import { DomainError } from '@/lib/result';
import { createWorld, type World } from './members';
import { createTestDb } from './pglite';

// Regression tests for defects found in the pre-release review (2026-12-13) that span more than
// one feature. Each test names the rule it protects.

let w: World;
let member: Actor;
beforeAll(async () => {
  w = await createWorld();
  member = await w.addMember('bob@example.com', 'Bo');
});
afterAll(async () => {
  await w.close();
});

const code = (promise: Promise<unknown>) =>
  promise.then(
    () => 'ok',
    (e: unknown) => (e instanceof DomainError ? e.code : `other: ${String(e)}`),
  );
const song = (title: string) => createSong(w.ctx(member), createSongInputSchema.parse({ title }));
const event = (name: string) =>
  createEvent(
    w.ctx(member),
    createEventInputSchema.parse({ name, type: 'jam', startsAt: '2026-02-01T19:00' }),
  );

describe('after a restore, every member can get back in (BR-12.3)', () => {
  it('lets a restored member set a password through an admin-issued reset link', async () => {
    const file = parseExport(JSON.stringify(await collectExport(w.db, w.band, w.clock.now())));
    const fresh = await createTestDb();
    try {
      await restoreExport(fresh.db, file, { adminPassword: 'a brand new password' });
      const ctx = (actor: Actor | null) => ({ db: fresh.db, clock: w.clock, actor });
      const admin: Actor = { userId: w.admin.userId, bandId: file.band.id, role: 'admin' };

      // Bo has no password after the restore. The admin issues a link, Bo redeems it.
      expect(await checkCredentialPassword(fresh.db, member.userId, 'anything at all')).toBe(false);
      const link = await createResetLink(ctx(admin), { userId: member.userId });
      await redeemReset(ctx(null), {
        token: link.token,
        password: 'bo is back again',
        clientKey: 'restore',
      });
      expect(await checkCredentialPassword(fresh.db, member.userId, 'bo is back again')).toBe(true);
      await expect(
        checkSignIn(ctx(null), { identifier: 'bob', clientKey: 'restore' }),
      ).resolves.toBeDefined();
    } finally {
      await fresh.close();
    }
  });
});

describe('a file given to restore is checked like any other input (X-7)', () => {
  interface ExportFile {
    band: { timeZone: string };
    songs: Record<string, unknown>[];
  }
  const tampered = async (change: (file: ExportFile) => void) => {
    await song(`Export Song ${Math.random()}`);
    const file = JSON.parse(
      JSON.stringify(await collectExport(w.db, w.band, w.clock.now())),
    ) as ExportFile;
    change(file);
    return () => parseExport(JSON.stringify(file));
  };

  it('refuses links that are not http(s)', async () => {
    for (const field of ['chordUrl', 'lyricsUrl', 'youtubeUrl', 'spotifyUrl']) {
      const parse = await tampered((file) => {
        file.songs[0]![field] = 'javascript:alert(1)';
      });
      expect(parse).toThrow(/does not match/);
    }
  });

  it('refuses an unknown time zone and a key that is not a key', async () => {
    expect(
      await tampered((file) => {
        file.band.timeZone = 'Mars/Olympus';
      }),
    ).toThrow(/does not match/);
    expect(
      await tampered((file) => {
        file.songs[0]!.preferredKey = '<script>';
      }),
    ).toThrow(/does not match/);
  });

  it('still accepts its own export unchanged', async () => {
    expect(await tampered(() => {})).not.toThrow();
  });
});

describe('a cancelled event keeps its setlist as it was', () => {
  it('refuses changing, reordering and removing songs, and allows them again once reopened', async () => {
    const e = await event('Frozen Jam');
    const first = await addSetlistItem(w.ctx(member), {
      eventId: e.id,
      songId: (await song('Frozen One')).id,
    });
    const second = await addSetlistItem(w.ctx(member), {
      eventId: e.id,
      songId: (await song('Frozen Two')).id,
    });
    await setEventStatus(w.ctx(member), { id: e.id, status: 'cancelled' });

    expect(await code(updateSetlistItem(w.ctx(member), { id: first.id, plannedKey: 'G' }))).toBe(
      'CONFLICT',
    );
    expect(
      await code(
        reorderSetlist(w.ctx(member), { eventId: e.id, orderedItemIds: [second.id, first.id] }),
      ),
    ).toBe('CONFLICT');
    expect(await code(removeSetlistItem(w.ctx(member), { id: first.id }))).toBe('CONFLICT');
    const frozen = await getEvent(w.ctx(member), { id: e.id });
    expect(frozen.setlist.map((i) => [i.id, i.position, i.plannedKey])).toEqual([
      [first.id, 1, null],
      [second.id, 2, null],
    ]);

    await setEventStatus(w.ctx(member), { id: e.id, status: 'planning' });
    await removeSetlistItem(w.ctx(member), { id: first.id });
    const reopened = await getEvent(w.ctx(member), { id: e.id });
    expect(reopened.setlist.map((i) => [i.id, i.position])).toEqual([[second.id, 1]]);
  });
});

describe('an archived event is not changed', () => {
  it('refuses a status change and "skip remaining" until it is restored', async () => {
    const e = await event('Archived Jam');
    const item = await addSetlistItem(w.ctx(member), {
      eventId: e.id,
      songId: (await song('Archived One')).id,
    });
    await archiveEvent(w.ctx(w.admin), { id: e.id });

    expect(
      await code(
        setEventStatus(w.ctx(member), {
          id: e.id,
          status: 'completed',
          markRemainingSkipped: true,
        }),
      ),
    ).toBe('CONFLICT');
    expect(await code(setEventStatus(w.ctx(member), { id: e.id, status: 'cancelled' }))).toBe(
      'CONFLICT',
    );
    const after = await getEvent(w.ctx(member), { id: e.id });
    expect(after.status).toBe('planning');
    expect(after.setlist.find((i) => i.id === item.id)?.status).toBe('planned');
  });
});
