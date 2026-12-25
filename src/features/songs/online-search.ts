import { and, eq } from 'drizzle-orm';
import { requireActor } from '@/lib/authz';
import type { Clock } from '@/lib/clock';
import type { Db } from '@/lib/db/types';
import {
  describeFetchFailure,
  failureCode,
  failureMessage,
  type ProviderFailureKind,
} from '@/lib/metadata/failure';
import type { ProviderResolution } from '@/lib/metadata/resolve';
import { metadataCache } from '@/lib/metadata/schema';
import { ProviderUnavailableError, type SongCandidate } from '@/lib/metadata/types';
import { defineOperation } from '@/lib/operations';
import { consume, rateLimitKey } from '@/lib/rate-limit';
import { DomainError } from '@/lib/result';
import type { Actor } from '@/lib/authz';
import { loadSongKeys, matchDuplicates } from './service';

// Online song search (FR-14): server side only, fail soft, cached, rate limited.

export const SEARCH_OPS = {
  searchOnline: defineOperation({ name: 'songs.searchOnline', role: 'member', fr: 'FR-14' }),
} as const;

export const SEARCH_LIMITS = {
  /** Per member (BR-14.4, AC-14.4). */
  perMinute: 10,
  maxResults: 8,
  cacheDays: 7,
} as const;

export interface Candidate {
  title: string;
  artist?: string;
  year?: number;
  genre?: string;
  /** Length in seconds, when the source knows it: prefills the song's length (BR-03.13). */
  durationSeconds?: number;
  source: string;
  sourceLabel: string;
  externalId: string;
  /** The Songbook already has this song (same duplicate rule as BR-03.1). */
  existingSongId?: string;
  existingArchived?: boolean;
}

export type SearchStatus = 'ok' | 'disabled' | 'not_configured' | 'unavailable';

/** Why the provider could not answer, in words for the member and a code for whoever runs the app (BR-14.8). */
export interface SearchFailureReason {
  kind: ProviderFailureKind;
  message: string;
  /** e.g. `HTTP 503` or `SELF_SIGNED_CERT_IN_CHAIN`. Never request or member data. */
  code?: string;
}

export interface OnlineSearchResult {
  status: SearchStatus;
  candidates: Candidate[];
  fromCache: boolean;
  /** Only with `unavailable`. */
  reason?: SearchFailureReason;
}

export interface OnlineSearchCtx {
  db: Db;
  clock: Clock;
  actor: Actor | null;
  /** Decides which provider to use right now (environment first, then admin setting). */
  resolveProvider: () => Promise<ProviderResolution>;
  /** Logs a failure without personal data. */
  onProviderError?: (error: unknown) => void;
}

const empty = (status: SearchStatus): OnlineSearchResult => ({
  status,
  candidates: [],
  fromCache: false,
});

async function readCache(
  db: Db,
  clock: Clock,
  provider: string,
  key: string,
): Promise<SongCandidate[] | null> {
  const [row] = await db
    .select()
    .from(metadataCache)
    .where(and(eq(metadataCache.provider, provider), eq(metadataCache.queryKey, key)));
  if (!row) return null;
  const maxAge = SEARCH_LIMITS.cacheDays * 24 * 60 * 60 * 1000;
  if (clock.now().getTime() - row.fetchedAt.getTime() > maxAge) return null;
  return row.results as SongCandidate[];
}

async function writeCache(
  db: Db,
  clock: Clock,
  provider: string,
  key: string,
  results: SongCandidate[],
): Promise<void> {
  const values = { results, fetchedAt: clock.now() };
  await db
    .insert(metadataCache)
    .values({ provider, queryKey: key, ...values })
    .onConflictDoUpdate({
      target: [metadataCache.provider, metadataCache.queryKey],
      set: values,
    });
}

/**
 * Search the online catalogue for song candidates. Never writes songs. A provider that is
 * missing, switched off or failing is a normal outcome (`status`), not an error (BR-14.8).
 */
export async function searchSongMetadata(
  ctx: OnlineSearchCtx,
  input: { q: string },
): Promise<OnlineSearchResult> {
  const actor = requireActor(ctx.actor, SEARCH_OPS.searchOnline.role);

  const limit = await consume(ctx.db, ctx.clock, rateLimitKey('metadata-search', actor.userId), {
    max: SEARCH_LIMITS.perMinute,
    windowMs: 60_000,
  });
  if (!limit.allowed) {
    throw new DomainError(
      'RATE_LIMITED',
      `Too many searches. Try again in ${limit.retryAfterSeconds} seconds, or add the song manually.`,
      { details: { retryAfterSeconds: limit.retryAfterSeconds } },
    );
  }

  const resolution = await ctx.resolveProvider();
  if (resolution.kind !== 'ready') return empty(resolution.kind);
  const { provider } = resolution;

  // Only case and spacing are folded. The Songbook's own normalisation also drops a leading
  // "the", which would make "The Who" and "who" share one cached answer.
  const key = input.q.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 200);
  let found = await readCache(ctx.db, ctx.clock, provider.id, key);
  const fromCache = found !== null;
  if (!found) {
    try {
      found = await provider.search(input.q, {
        limit: SEARCH_LIMITS.maxResults,
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      // Expected: timeouts, 429/503, outages. Logged by name only, then "add manually", with
      // the kind of failure so the screen can say why.
      ctx.onProviderError?.(error);
      const failure =
        error instanceof ProviderUnavailableError ? error.failure : describeFetchFailure(error);
      const code = failureCode(failure);
      return {
        ...empty('unavailable'),
        reason: {
          kind: failure.kind,
          message: failureMessage(failure, provider.label),
          ...(code ? { code } : {}),
        },
      };
    }
    await writeCache(ctx.db, ctx.clock, provider.id, key, found);
  }

  const rows = await loadSongKeys(ctx.db, actor.bandId);
  const candidates: Candidate[] = found.slice(0, SEARCH_LIMITS.maxResults).map((c) => {
    const matches = matchDuplicates(rows, c);
    // Prefer a live song over an archived one when both match.
    const existing = matches.find((m) => !m.archived) ?? matches[0];
    return {
      title: c.title,
      artist: c.artist,
      year: c.year,
      genre: c.genre,
      ...(c.durationSeconds ? { durationSeconds: c.durationSeconds } : {}),
      source: provider.id,
      sourceLabel: provider.label,
      externalId: c.sourceId,
      ...(existing ? { existingSongId: existing.id, existingArchived: existing.archived } : {}),
    };
  });
  return { status: 'ok', candidates, fromCache };
}
