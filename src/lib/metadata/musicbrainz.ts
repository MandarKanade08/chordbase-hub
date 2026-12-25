import { z } from 'zod';
import { DURATION_MAX_SECONDS } from '@/lib/music/duration';
import { normalizeForMatch } from '@/lib/text/normalize';
import { describeFetchFailure, describeHttpFailure, type ProviderFailure } from './failure';
import { realSleep, type Sleep } from './resilience';
import { ProviderUnavailableError, type SongCandidate, type SongMetadataProvider } from './types';

// Shape taken from the public MusicBrainz web-service documentation (/ws/2/recording, fmt=json).
// Fixtures in tests are hand-built from it; check against the live API once, with the owner's
// approval (ADR-0017). Every field is optional so a small change upstream degrades to "no result"
// rather than breaking.
const recordingSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  'first-release-date': z.string().optional(),
  /** Length of the recording in milliseconds. */
  length: z.number().nullish(),
  'artist-credit': z
    .array(z.object({ name: z.string().optional(), joinphrase: z.string().optional() }))
    .optional(),
  genres: z.array(z.object({ name: z.string() })).optional(),
});
const responseSchema = z.object({ recordings: z.array(recordingSchema).default([]) });

const LUCENE_SPECIAL = /[+\-!(){}[\]^"~*?:\\/&|]/g;
const MAX_TERMS = 6;
const FETCH_LIMIT = 25;

/**
 * Every word must appear in the title or the artist, the same idea as the Songbook search:
 * `(recording:perfect OR artist:perfect) AND (recording:sheeran OR artist:sheeran)`.
 */
export function buildQuery(text: string): string {
  const terms = text
    .replace(LUCENE_SPECIAL, ' ')
    .split(/\s+/)
    .filter((t) => t && !/^(and|or|not)$/i.test(t))
    .slice(0, MAX_TERMS);
  return terms.map((t) => `(recording:${t} OR artist:${t})`).join(' AND ');
}

function artistOf(credit: z.infer<typeof recordingSchema>['artist-credit']): string | undefined {
  const text = (credit ?? [])
    .map((c) => `${c.name ?? ''}${c.joinphrase ?? ''}`)
    .join('')
    .trim();
  return text || undefined;
}

function yearOf(date: string | undefined): number | undefined {
  const year = Number(date?.slice(0, 4));
  return Number.isInteger(year) && year >= 1000 ? year : undefined;
}

/** Milliseconds to whole seconds; lengths the Songbook would refuse are left out. */
function secondsOf(length: number | null | undefined): number | undefined {
  if (typeof length !== 'number' || !Number.isFinite(length)) return undefined;
  const seconds = Math.round(length / 1000);
  return seconds >= 1 && seconds <= DURATION_MAX_SECONDS ? seconds : undefined;
}

/**
 * Collapse identical (title, artist) pairs, keeping the first and the earliest year (BR-14.6).
 * The first entry that knows a length supplies it.
 */
export function collapse(candidates: SongCandidate[], max: number): SongCandidate[] {
  const seen = new Map<string, SongCandidate>();
  for (const candidate of candidates) {
    const key = `${normalizeForMatch(candidate.title)}|${normalizeForMatch(candidate.artist ?? '')}`;
    const existing = seen.get(key);
    if (!existing) {
      seen.set(key, { ...candidate });
    } else {
      if (candidate.year && (!existing.year || candidate.year < existing.year)) {
        existing.year = candidate.year;
      }
      existing.durationSeconds ??= candidate.durationSeconds;
    }
  }
  return [...seen.values()].slice(0, max);
}

export interface MusicBrainzOptions {
  userAgent: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** Called before every outbound request (spacing between requests). */
  beforeRequest?: () => Promise<void>;
  sleep?: Sleep;
  retryDelayMs?: number;
}

export function createMusicBrainzProvider(options: MusicBrainzOptions): SongMetadataProvider {
  const baseUrl = options.baseUrl ?? 'https://musicbrainz.org';
  const doFetch = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 3000;
  const retryDelayMs = options.retryDelayMs ?? 1000;
  const sleep = options.sleep ?? realSleep;

  async function request(url: string, outer: AbortSignal): Promise<Response> {
    await options.beforeRequest?.();
    const signal = AbortSignal.any([outer, AbortSignal.timeout(timeoutMs)]);
    // Only the query goes out: no cookies, no member, band or session data (BR-14.5).
    return doFetch(url, {
      headers: { 'User-Agent': options.userAgent, Accept: 'application/json' },
      signal,
      credentials: 'omit',
      cache: 'no-store',
    });
  }

  return {
    id: 'musicbrainz',
    label: 'MusicBrainz',
    async search(query, { limit, signal }) {
      const luceneQuery = buildQuery(query);
      if (!luceneQuery) return [];
      const url = `${baseUrl}/ws/2/recording?${new URLSearchParams({
        query: luceneQuery,
        fmt: 'json',
        limit: String(FETCH_LIMIT),
      })}`;

      let response: Response | undefined;
      // Why the last attempt threw, for the message on the add-song screen (BR-14.8).
      let thrown: ProviderFailure = { kind: 'connection' };
      // One retry with a pause on 429/503, a network error or a timeout (BR-14.8).
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          response = await request(url, signal);
          if (response.status !== 429 && response.status !== 503) break;
        } catch (error) {
          response = undefined;
          thrown = describeFetchFailure(error);
        }
        if (attempt === 0) await sleep(retryDelayMs);
      }
      if (!response) throw new ProviderUnavailableError('network error or timeout', thrown);
      if (!response.ok) {
        throw new ProviderUnavailableError(
          `HTTP ${response.status}`,
          describeHttpFailure(response.status),
        );
      }

      const parsed = responseSchema.safeParse(await response.json().catch(() => null));
      if (!parsed.success) {
        throw new ProviderUnavailableError('unexpected response', { kind: 'bad_response' });
      }

      return collapse(
        parsed.data.recordings.map((r) => ({
          sourceId: r.id,
          title: r.title,
          artist: artistOf(r['artist-credit']),
          year: yearOf(r['first-release-date']),
          genre: r.genres?.[0]?.name,
          durationSeconds: secondsOf(r.length),
        })),
        limit,
      );
    },
  };
}
