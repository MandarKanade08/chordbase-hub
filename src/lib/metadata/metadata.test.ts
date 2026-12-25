import { describe, expect, it, vi } from 'vitest';
import { APP } from '@/config/app';
import { buildUserAgent, CONTACT_MAX_LENGTH, effectiveContact, parseContact } from './contact';
import type { ProviderFailure } from './failure';
import { buildQuery, collapse, createMusicBrainzProvider } from './musicbrainz';
import { createBreaker, createSpacer } from './resilience';
import { guardProvider } from './resolve';
import { ProviderUnavailableError, type SongMetadataProvider } from './types';

// Hand-built from the public MusicBrainz documentation (no live call was made).
const FIXTURE = {
  created: '2026-12-09T10:00:00.000Z',
  count: 4,
  offset: 0,
  recordings: [
    {
      id: 'rec-1',
      score: 100,
      title: 'Perfect',
      'first-release-date': '2017-03-03',
      'artist-credit': [{ name: 'Ed Sheeran', joinphrase: '' }],
      genres: [{ name: 'pop' }],
    },
    {
      id: 'rec-2',
      score: 98,
      title: 'Perfect (live)',
      'first-release-date': '2016-12-01',
      'artist-credit': [{ name: 'Ed Sheeran', joinphrase: '' }],
    },
    {
      id: 'rec-3',
      score: 90,
      title: 'Perfect',
      'first-release-date': '2018',
      'artist-credit': [
        { name: 'Beyoncé', joinphrase: ' & ' },
        { name: 'Ed Sheeran', joinphrase: '' },
      ],
    },
    { id: 'rec-4', score: 50, title: 'No credit' },
  ],
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function provider(fetchImpl: typeof fetch, extra = {}) {
  return createMusicBrainzProvider({
    userAgent: 'ChordBaseHub/0.1.0 (https://band.example.org)',
    fetch: fetchImpl,
    sleep: async () => {},
    ...extra,
  });
}
const search = (p: ReturnType<typeof provider>, q = 'perfect ed sheeran', limit = 8) =>
  p.search(q, { limit, signal: new AbortController().signal });

describe('contact', () => {
  it('accepts web addresses and email addresses', () => {
    expect(parseContact(' https://band.test/hub ')).toEqual({
      ok: true,
      value: 'https://band.test/hub',
    });
    expect(parseContact('ada@band.test')).toEqual({ ok: true, value: 'ada@band.test' });
  });

  it('rejects empty, malformed, overlong, header-unsafe and placeholder values', () => {
    for (const bad of [
      '',
      'not a contact',
      'ftp://band.test',
      'javascript:alert(1)',
      'https://band.test/(x)',
      'ada@band.test\r\nX-Evil: 1',
      `https://band.test/${'a'.repeat(CONTACT_MAX_LENGTH)}`,
      'https://github.com/your-name/chordbase-hub',
      'owner@example.com',
      'https://example.org/changeme',
    ]) {
      expect(parseContact(bad).ok, bad).toBe(false);
    }
  });

  it('rejects addresses of this computer, which are no way to reach anyone', () => {
    for (const local of [
      'http://localhost',
      'http://localhost:3000',
      'https://LOCALHOST/hub',
      'http://app.localhost:3000',
      'http://127.0.0.1:3000',
      'http://0.0.0.0',
      'http://[::1]:3000',
    ]) {
      const checked = parseContact(local);
      expect(checked.ok, local).toBe(false);
      expect(!checked.ok && checked.error, local).toMatch(/only works on this computer/);
    }
    // A stored local address no longer counts as a contact.
    expect(effectiveContact(undefined, 'http://localhost:3000')).toBeNull();
    // Hosts that merely contain the word are fine.
    expect(parseContact('https://localhost-band.test').ok).toBe(true);
  });

  it('prefers a real environment value, then the stored one, else none', () => {
    expect(effectiveContact('https://env.test', 'https://db.test')).toEqual({
      contact: 'https://env.test',
      source: 'env',
    });
    expect(effectiveContact(undefined, 'https://db.test')).toEqual({
      contact: 'https://db.test',
      source: 'settings',
    });
    // A placeholder or invalid environment value does not count as "set".
    expect(effectiveContact('https://github.com/your-name/x', 'https://db.test')?.source).toBe(
      'settings',
    );
    expect(effectiveContact('', null)).toBeNull();
    expect(effectiveContact(undefined, 'nonsense')).toBeNull();
  });

  it('builds the User-Agent as ChordBaseHub/<version> (<contact>) (AC-14.6)', () => {
    expect(buildUserAgent('https://band.test')).toBe(
      `ChordBaseHub/${APP.version} (https://band.test)`,
    );
    expect(buildUserAgent('a@b.test', '2.0.0')).toBe('ChordBaseHub/2.0.0 (a@b.test)');
  });
});

describe('MusicBrainz query', () => {
  it('requires every word in the title or the artist', () => {
    expect(buildQuery('Perfect Ed Sheeran')).toBe(
      '(recording:Perfect OR artist:Perfect) AND (recording:Ed OR artist:Ed) AND (recording:Sheeran OR artist:Sheeran)',
    );
  });

  it('removes search-syntax characters and operators, and caps the word count', () => {
    expect(buildQuery('AC/DC: "Back" in (Black)! AND OR')).toBe(
      '(recording:AC OR artist:AC) AND (recording:DC OR artist:DC) AND (recording:Back OR artist:Back) AND (recording:in OR artist:in) AND (recording:Black OR artist:Black)',
    );
    expect(buildQuery('a b c d e f g h').split(' AND ')).toHaveLength(6);
    expect(buildQuery('  !!  ')).toBe('');
  });
});

describe('MusicBrainz provider', () => {
  it('sends only the query, with the identifying User-Agent and no credentials', async () => {
    const fetchMock = vi.fn(async () => json(FIXTURE));
    await search(provider(fetchMock as unknown as typeof fetch));
    const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const [url, init] = call;
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe('https://musicbrainz.org/ws/2/recording');
    expect([...parsed.searchParams.keys()].sort()).toEqual(['fmt', 'limit', 'query']);
    expect(parsed.searchParams.get('fmt')).toBe('json');
    expect(init.headers).toEqual({
      'User-Agent': 'ChordBaseHub/0.1.0 (https://band.example.org)',
      Accept: 'application/json',
    });
    expect(init.credentials).toBe('omit');
  });

  it('maps recordings to candidates and collapses duplicates keeping the earliest year', async () => {
    const results = await search(provider((async () => json(FIXTURE)) as typeof fetch));
    expect(results).toEqual(
      [
        { sourceId: 'rec-1', title: 'Perfect', artist: 'Ed Sheeran', year: 2016, genre: 'pop' },
        { sourceId: 'rec-3', title: 'Perfect', artist: 'Beyoncé & Ed Sheeran', year: 2018 },
        { sourceId: 'rec-4', title: 'No credit' },
      ].map((c) => expect.objectContaining(c)),
    );
  });

  it('returns at most the requested number of candidates', async () => {
    const results = await search(provider((async () => json(FIXTURE)) as typeof fetch), 'x', 2);
    expect(results).toHaveLength(2);
  });

  it('does not call the service for a query without searchable words', async () => {
    const fetchMock = vi.fn();
    expect(await search(provider(fetchMock as unknown as typeof fetch), '!!!')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('treats an empty result as no candidates', async () => {
    expect(await search(provider((async () => json({ recordings: [] })) as typeof fetch))).toEqual(
      [],
    );
    expect(await search(provider((async () => json({})) as typeof fetch))).toEqual([]);
  });

  it('waits for the spacer before every request', async () => {
    const beforeRequest = vi.fn(async () => {});
    await search(provider((async () => json(FIXTURE)) as typeof fetch, { beforeRequest }));
    expect(beforeRequest).toHaveBeenCalledTimes(1);
  });

  it('retries once after a 503 and then succeeds', async () => {
    const sleep = vi.fn(async () => {});
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({}, 503))
      .mockResolvedValueOnce(json(FIXTURE));
    const results = await search(
      provider(fetchMock as unknown as typeof fetch, { sleep, retryDelayMs: 1234 }),
    );
    expect(results.length).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(1234);
  });

  it('gives up after one retry and reports the provider unavailable', async () => {
    for (const status of [429, 503]) {
      const fetchMock = vi.fn(async () => json({}, status));
      await expect(search(provider(fetchMock as unknown as typeof fetch))).rejects.toBeInstanceOf(
        ProviderUnavailableError,
      );
      expect(fetchMock).toHaveBeenCalledTimes(2);
    }
  });

  it('reports other HTTP errors without retrying', async () => {
    const fetchMock = vi.fn(async () => json({}, 400));
    await expect(search(provider(fetchMock as unknown as typeof fetch))).rejects.toThrow(
      'HTTP 400',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('treats network errors and timeouts as unavailable (AC-14.2)', async () => {
    const down = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(search(provider(down as unknown as typeof fetch))).rejects.toBeInstanceOf(
      ProviderUnavailableError,
    );
    expect(down).toHaveBeenCalledTimes(2);

    const hangs = (async (_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      })) as unknown as typeof fetch;
    await expect(search(provider(hangs, { timeoutMs: 5 }))).rejects.toBeInstanceOf(
      ProviderUnavailableError,
    );
  });

  it('rejects an unreadable or unexpected body', async () => {
    await expect(
      search(provider((async () => new Response('<html>', { status: 200 })) as typeof fetch)),
    ).rejects.toThrow('unexpected response');
    await expect(
      search(provider((async () => json({ recordings: [{ id: 1 }] })) as typeof fetch)),
    ).rejects.toThrow('unexpected response');
  });
});

describe('MusicBrainz provider: why it could not answer (BR-14.8)', () => {
  /** The failure a search ends with. */
  async function failureOf(fetchImpl: typeof fetch, extra = {}): Promise<ProviderFailure> {
    const error = await search(provider(fetchImpl, extra)).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ProviderUnavailableError);
    return (error as ProviderUnavailableError).failure;
  }
  const throwing = (code: string) =>
    (async () => {
      throw Object.assign(new TypeError('fetch failed'), {
        cause: Object.assign(new Error('inner'), { code }),
      });
    }) as unknown as typeof fetch;

  it('names a certificate the server does not trust, as an inspecting network presents', async () => {
    expect(await failureOf(throwing('SELF_SIGNED_CERT_IN_CHAIN'))).toEqual({
      kind: 'certificate',
      code: 'SELF_SIGNED_CERT_IN_CHAIN',
    });
  });

  it('names a host that cannot be found, and a refused connection', async () => {
    expect(await failureOf(throwing('ENOTFOUND'))).toEqual({ kind: 'dns', code: 'ENOTFOUND' });
    expect(await failureOf(throwing('ECONNREFUSED'))).toEqual({
      kind: 'connection',
      code: 'ECONNREFUSED',
    });
  });

  it('names a timeout', async () => {
    const hangs = (async (_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        // What `fetch` rejects with when its `AbortSignal.timeout` fires.
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })) as unknown as typeof fetch;
    expect(await failureOf(hangs, { timeoutMs: 5 })).toEqual({ kind: 'timeout' });
  });

  it.each([
    [429, 'rate_limited'],
    [503, 'busy'],
    [403, 'refused'],
    [500, 'http'],
  ] as const)('names HTTP %i as %s', async (status, kind) => {
    expect(await failureOf((async () => json({}, status)) as typeof fetch)).toEqual({
      kind,
      code: `HTTP ${status}`,
    });
  });

  it('names an answer it cannot read', async () => {
    expect(
      await failureOf((async () => new Response('<html>', { status: 200 })) as typeof fetch),
    ).toEqual({ kind: 'bad_response' });
  });

  it('reports what the last attempt met', async () => {
    let call = 0;
    const thenBusy = (async () => {
      call += 1;
      if (call === 1) throw new TypeError('fetch failed');
      return json({}, 503);
    }) as unknown as typeof fetch;
    expect(await failureOf(thenBusy)).toEqual({ kind: 'busy', code: 'HTTP 503' });

    call = 0;
    const thenGone = (async () => {
      call += 1;
      if (call === 1) return json({}, 503);
      throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
    }) as unknown as typeof fetch;
    expect(await failureOf(thenGone)).toEqual({ kind: 'dns', code: 'ENOTFOUND' });
  });
});

describe('MusicBrainz provider: the length of a recording (BR-03.13)', () => {
  const withLengths = (lengths: unknown[]) => ({
    recordings: lengths.map((length, i) => ({ id: `len-${i}`, title: `Song ${i}`, length })),
  });

  it('turns milliseconds into whole seconds', async () => {
    const results = await search(
      provider((async () => json(withLengths([258_000, 225_499, 225_500]))) as typeof fetch),
    );
    expect(results.map((r) => r.durationSeconds)).toEqual([258, 225, 226]);
  });

  it('leaves out a length that is missing or that the Songbook would refuse', async () => {
    const results = await search(
      provider((async () => json(withLengths([null, 0, 400, 7_201_000]))) as typeof fetch),
    );
    expect(results.map((r) => r.durationSeconds)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('still reads recordings that carry no length at all', async () => {
    const results = await search(provider((async () => json(FIXTURE)) as typeof fetch));
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((r) => r.durationSeconds === undefined)).toBe(true);
  });

  it('keeps the first known length when duplicates collapse', () => {
    expect(
      collapse(
        [
          { sourceId: '1', title: 'Hello', artist: 'Adele' },
          { sourceId: '2', title: 'Hello (live)', artist: 'Adele', durationSeconds: 300 },
          { sourceId: '3', title: 'Hello', artist: 'Adele', durationSeconds: 295 },
        ],
        5,
      ),
    ).toEqual([{ sourceId: '1', title: 'Hello', artist: 'Adele', durationSeconds: 300 }]);
  });
});

describe('guardProvider (BR-14.8)', () => {
  function guarded(search: SongMetadataProvider['search']) {
    let now = 0;
    const breaker = createBreaker({ threshold: 2, cooldownMs: 60_000, now: () => now });
    const provider = guardProvider({ id: 'fake', label: 'Fake', search }, breaker);
    const run = () =>
      provider.search('q', { limit: 8, signal: new AbortController().signal }).then(
        (found) => found,
        (e: unknown) => e as ProviderUnavailableError,
      );
    return { run, advance: (ms: number) => (now += ms), provider };
  }

  it('keeps the provider’s id and label', () => {
    const { provider } = guarded(async () => []);
    expect(provider).toMatchObject({ id: 'fake', label: 'Fake' });
  });

  it('pauses after two failures and says which failure caused the pause', async () => {
    const inner = vi.fn(async (): Promise<never> => {
      throw new ProviderUnavailableError('HTTP 503', { kind: 'busy', code: 'HTTP 503' });
    });
    const { run, advance } = guarded(inner);
    expect(((await run()) as ProviderUnavailableError).failure.kind).toBe('busy');
    expect(((await run()) as ProviderUnavailableError).failure.kind).toBe('busy');

    const paused = (await run()) as ProviderUnavailableError;
    expect(paused.failure).toEqual({ kind: 'paused', last: { kind: 'busy', code: 'HTTP 503' } });
    // No request was made while paused.
    expect(inner).toHaveBeenCalledTimes(2);

    advance(60_000);
    await run();
    expect(inner).toHaveBeenCalledTimes(3);
  });

  it('forgets the failure once a search succeeds, and copes with errors of any kind', async () => {
    let mode: 'ok' | 'odd' = 'odd';
    const { run, advance } = guarded(async () => {
      if (mode === 'odd') throw new Error('not a provider error');
      return [];
    });
    expect(await run()).toBeInstanceOf(Error);
    expect(await run()).toBeInstanceOf(Error);
    // An error without a kind of its own pauses the search as "could not connect".
    expect(((await run()) as ProviderUnavailableError).failure).toEqual({
      kind: 'paused',
      last: { kind: 'connection' },
    });

    advance(60_000);
    mode = 'ok';
    expect(await run()).toEqual([]);
    mode = 'odd';
    expect(await run()).toBeInstanceOf(Error);
    advance(1);
    // One failure after a success does not pause anything.
    mode = 'ok';
    expect(await run()).toEqual([]);
  });
});

describe('collapse', () => {
  it('collapses by normalised title and artist and caps the list', () => {
    const list = collapse(
      [
        { sourceId: '1', title: 'Hello', artist: 'Adele', year: 2015 },
        { sourceId: '2', title: 'hello (live)', artist: 'ADELE', year: 2014 },
        { sourceId: '3', title: 'Hello', artist: 'Adele' },
        { sourceId: '4', title: 'Other', artist: 'Adele' },
      ],
      2,
    );
    expect(list).toEqual([
      { sourceId: '1', title: 'Hello', artist: 'Adele', year: 2014 },
      { sourceId: '4', title: 'Other', artist: 'Adele' },
    ]);
  });
});

describe('spacer', () => {
  it('spaces consecutive calls at least the minimum gap apart', async () => {
    let now = 1000;
    const sleeps: number[] = [];
    const wait = createSpacer(
      1000,
      async (ms) => {
        sleeps.push(ms);
        now += ms;
      },
      () => now,
    );
    await wait(); // free slot
    await wait(); // must wait a full gap
    now += 400;
    await wait(); // 600 ms left
    expect(sleeps).toEqual([1000, 600]);
  });
});

describe('breaker', () => {
  it('opens after the threshold, closes after the cooldown and resets on success', () => {
    let now = 0;
    const breaker = createBreaker({ threshold: 2, cooldownMs: 60_000, now: () => now });
    expect(breaker.canRequest()).toBe(true);
    breaker.failure();
    expect(breaker.canRequest()).toBe(true);
    breaker.failure();
    expect(breaker.canRequest()).toBe(false);
    now = 59_999;
    expect(breaker.canRequest()).toBe(false);
    now = 60_000;
    expect(breaker.canRequest()).toBe(true);
    breaker.success();
    breaker.failure();
    expect(breaker.canRequest()).toBe(true);
  });
});
