import { describe, expect, it, vi } from 'vitest';
import { APP } from '@/config/app';
import { buildUserAgent, CONTACT_MAX_LENGTH, effectiveContact, parseContact } from './contact';
import { buildQuery, collapse, createMusicBrainzProvider } from './musicbrainz';
import { createBreaker, createSpacer } from './resilience';
import { ProviderUnavailableError } from './types';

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
