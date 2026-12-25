import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Actor } from '@/lib/authz';
import type { ProviderResolution } from '@/lib/metadata/resolve';
import {
  ProviderUnavailableError,
  type SongCandidate,
  type SongMetadataProvider,
} from '@/lib/metadata/types';
import { DomainError } from '@/lib/result';
import { createWorld, type World } from '@/test/members';
import { rowsOf } from '@/test/pglite';
import { searchSongMetadata, type OnlineSearchCtx } from './online-search';
import { createSong } from './service';
import { createSongInputSchema } from './validation';

let w: World;
let member: Actor;

beforeAll(async () => {
  w = await createWorld();
  member = await w.addMember('bo@example.com', 'Bo');
  await createSong(
    w.ctx(w.admin),
    createSongInputSchema.parse({ title: 'Perfect', artist: 'Ed Sheeran' }),
  );
});
afterAll(async () => {
  await w.close();
});

const CANDIDATES: SongCandidate[] = [
  { sourceId: 'rec-1', title: 'Perfect', artist: 'Ed Sheeran', year: 2017, genre: 'pop' },
  { sourceId: 'rec-2', title: 'Perfect', artist: 'Beyoncé', year: 2013 },
  { sourceId: 'rec-3', title: 'Shape of You', artist: 'Ed Sheeran', year: 2017 },
];

function fakeProvider(impl?: SongMetadataProvider['search']) {
  const search = vi.fn(impl ?? (async () => CANDIDATES));
  const provider: SongMetadataProvider = { id: 'fake', label: 'Fake Catalogue', search };
  return { provider, search };
}

function ctxFor(
  actor: Actor | null,
  resolution: ProviderResolution,
  onProviderError?: (e: unknown) => void,
): OnlineSearchCtx {
  return { ...w.ctx(actor), resolveProvider: async () => resolution, onProviderError };
}
const ready = (provider: SongMetadataProvider): ProviderResolution => ({
  kind: 'ready',
  provider,
  source: 'env',
});

let counter = 0;
const uniqueQuery = (label: string) => `${label} ${(counter += 1)}`;

describe('online search', () => {
  it('returns candidates and marks the one already in the Songbook (AC-14.1)', async () => {
    const { provider, search } = fakeProvider();
    const result = await searchSongMetadata(ctxFor(member, ready(provider)), {
      q: uniqueQuery('perfect'),
    });
    expect(result.status).toBe('ok');
    expect(result.fromCache).toBe(false);
    expect(result.candidates).toHaveLength(3);
    const [inBook, otherArtist, notInBook] = result.candidates;
    expect(inBook).toMatchObject({
      title: 'Perfect',
      artist: 'Ed Sheeran',
      year: 2017,
      genre: 'pop',
      source: 'fake',
      sourceLabel: 'Fake Catalogue',
      externalId: 'rec-1',
      existingArchived: false,
    });
    expect(inBook?.existingSongId).toBeTruthy();
    expect(otherArtist?.existingSongId).toBeUndefined();
    expect(notInBook?.existingSongId).toBeUndefined();
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('never creates songs', async () => {
    const before = rowsOf<{ n: number }>(
      await w.db.execute(sql`select count(*)::int n from songs`),
    );
    await searchSongMetadata(ctxFor(member, ready(fakeProvider().provider)), {
      q: uniqueQuery('nothing saved'),
    });
    const after = rowsOf<{ n: number }>(await w.db.execute(sql`select count(*)::int n from songs`));
    expect(after[0]?.n).toBe(before[0]?.n);
  });

  it('serves a repeated query from the cache for seven days, then asks again (AC-14.3)', async () => {
    const { provider, search } = fakeProvider();
    const q = uniqueQuery('Cache Me');
    const ctx = ctxFor(member, ready(provider));
    await searchSongMetadata(ctx, { q });
    const again = await searchSongMetadata(ctx, { q: `  ${q.toUpperCase()} ` });
    expect(again.fromCache).toBe(true);
    expect(again.candidates).toHaveLength(3);
    expect(search).toHaveBeenCalledTimes(1);

    w.clock.advance(6 * 24 * 3600 * 1000);
    await searchSongMetadata(ctx, { q });
    expect(search).toHaveBeenCalledTimes(1);

    w.clock.advance(2 * 24 * 3600 * 1000);
    const stale = await searchSongMetadata(ctx, { q });
    expect(stale.fromCache).toBe(false);
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('applies the Songbook match per band even when results come from the shared cache', async () => {
    const { provider } = fakeProvider();
    const q = uniqueQuery('shared');
    await searchSongMetadata(ctxFor(member, ready(provider)), { q });
    const { addOtherBand } = await import('@/test/members');
    const other = await addOtherBand(w, 'Cache Band');
    const result = await searchSongMetadata(ctxFor(other, ready(provider)), { q });
    expect(result.fromCache).toBe(true);
    expect(result.candidates.every((c) => c.existingSongId === undefined)).toBe(true);
  });

  it('flags a match that is archived, and prefers a live song over an archived one', async () => {
    const { archiveSong } = await import('./service');
    const old = await createSong(
      w.ctx(w.admin),
      createSongInputSchema.parse({ title: 'Shape of You', artist: 'Ed Sheeran' }),
    );
    await archiveSong(w.ctx(w.admin), { id: old.id });
    const archived = await searchSongMetadata(ctxFor(member, ready(fakeProvider().provider)), {
      q: uniqueQuery('shape'),
    });
    expect(archived.candidates[2]).toMatchObject({
      existingSongId: old.id,
      existingArchived: true,
    });

    const live = await createSong(
      w.ctx(w.admin),
      createSongInputSchema.parse({
        title: 'Shape of You',
        artist: 'Ed Sheeran',
        confirmNotDuplicate: 'true',
      }),
    );
    const both = await searchSongMetadata(ctxFor(member, ready(fakeProvider().provider)), {
      q: uniqueQuery('shape again'),
    });
    expect(both.candidates[2]).toMatchObject({ existingSongId: live.id, existingArchived: false });
  });

  it('fails soft when the provider is unavailable and does not cache the failure (AC-14.2)', async () => {
    const onError = vi.fn();
    const { provider, search } = fakeProvider(async () => {
      throw new ProviderUnavailableError('HTTP 503', { kind: 'busy', code: 'HTTP 503' });
    });
    const q = uniqueQuery('down');
    const result = await searchSongMetadata(ctxFor(member, ready(provider), onError), { q });
    expect(result).toEqual({
      status: 'unavailable',
      candidates: [],
      fromCache: false,
      // The screen says why, and gives whoever runs the app a code to go by (BR-14.8).
      reason: {
        kind: 'busy',
        message: 'Fake Catalogue is busy or down right now.',
        code: 'HTTP 503',
      },
    });
    expect(onError).toHaveBeenCalledTimes(1);

    search.mockImplementation(async () => CANDIDATES);
    const retry = await searchSongMetadata(ctxFor(member, ready(provider)), { q });
    expect(retry.status).toBe('ok');
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('names the reason for every kind of failure, and never more than that (BR-14.8)', async () => {
    // A member of their own, so these searches do not use up another test's allowance.
    const asker = await w.addMember('why@example.com', 'Why');
    const reasonFor = async (error: unknown) => {
      const { provider } = fakeProvider(async () => {
        throw error;
      });
      const result = await searchSongMetadata(ctxFor(asker, ready(provider)), {
        q: uniqueQuery('why'),
      });
      expect(result.status).toBe('unavailable');
      return result.reason;
    };

    // A network that inspects HTTPS: the case this app meets on an office network.
    expect(
      await reasonFor(
        new ProviderUnavailableError('network error or timeout', {
          kind: 'certificate',
          code: 'SELF_SIGNED_CERT_IN_CHAIN',
        }),
      ),
    ).toEqual({
      kind: 'certificate',
      message: expect.stringContaining('certificate it does not trust'),
      code: 'SELF_SIGNED_CERT_IN_CHAIN',
    });

    // Paused by the circuit breaker: the reason that opened it comes along.
    const paused = await reasonFor(
      new ProviderUnavailableError('circuit open', { kind: 'paused', last: { kind: 'timeout' } }),
    );
    expect(paused?.kind).toBe('paused');
    expect(paused?.message).toMatch(/paused for a minute.*did not answer in time/);
    expect(paused).not.toHaveProperty('code');

    // An error that is not the provider's own: still a reason, without its message or stack.
    const other = await reasonFor(new Error('secret detail in /srv/app/config'));
    expect(other).toEqual({
      kind: 'connection',
      message: 'The app could not connect to Fake Catalogue.',
    });
    expect(JSON.stringify(other)).not.toContain('secret');

    // A provider error without a kind (older code, tests) defaults to "could not connect".
    expect((await reasonFor(new ProviderUnavailableError('whatever')))?.kind).toBe('connection');
  });

  it('passes the length of a recording on, when the source knows it (BR-03.13)', async () => {
    const { provider } = fakeProvider(async () => [
      { sourceId: 'len-1', title: 'Timed Song', artist: 'Someone', durationSeconds: 225 },
      { sourceId: 'len-2', title: 'Untimed Song', artist: 'Someone' },
    ]);
    const timer = await w.addMember('timer@example.com', 'Timer');
    const result = await searchSongMetadata(ctxFor(timer, ready(provider)), {
      q: uniqueQuery('timed'),
    });
    expect(result.candidates[0]).toMatchObject({ title: 'Timed Song', durationSeconds: 225 });
    expect(result.candidates[1]).not.toHaveProperty('durationSeconds');
    expect(result).not.toHaveProperty('reason');
  });

  it('reports a switched-off or unconfigured provider without calling anything', async () => {
    expect(await searchSongMetadata(ctxFor(member, { kind: 'disabled' }), { q: 'abc' })).toEqual({
      status: 'disabled',
      candidates: [],
      fromCache: false,
    });
    expect(
      (await searchSongMetadata(ctxFor(member, { kind: 'not_configured' }), { q: 'abc' })).status,
    ).toBe('not_configured');
  });

  it('limits each member to 10 searches a minute, without calling the provider (AC-14.4)', async () => {
    const solo = await w.addMember('limit@example.com', 'Limit');
    const { provider, search } = fakeProvider();
    const ctx = ctxFor(solo, ready(provider));
    for (let i = 0; i < 10; i += 1) {
      await searchSongMetadata(ctx, { q: uniqueQuery('limit') });
    }
    expect(search).toHaveBeenCalledTimes(10);
    const error = await searchSongMetadata(ctx, { q: uniqueQuery('limit') }).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('RATE_LIMITED');
    expect(search).toHaveBeenCalledTimes(10);

    // Another member is not affected, and the window resets after a minute.
    await searchSongMetadata(ctxFor(member, ready(provider)), { q: uniqueQuery('other member') });
    w.clock.advance(61_000);
    await expect(searchSongMetadata(ctx, { q: uniqueQuery('after') })).resolves.toBeDefined();
  });

  it('requires a signed-in member', async () => {
    await expect(
      searchSongMetadata(ctxFor(null, ready(fakeProvider().provider)), { q: 'abc' }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('hands the provider only the query text (AC-14.6)', async () => {
    const { provider, search } = fakeProvider();
    const q = uniqueQuery('privacy');
    await searchSongMetadata(ctxFor(member, ready(provider)), { q });
    const call = search.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(call[0]).toBe(q);
    expect(Object.keys(call[1]).sort()).toEqual(['limit', 'signal']);
  });
});
