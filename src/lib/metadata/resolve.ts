import type { Env } from '@/config/env';
import type { Db } from '../db/types';
import { getSetting } from '../settings';
import {
  buildUserAgent,
  CONTACT_SETTING_KEY,
  effectiveContact,
  type ContactSource,
} from './contact';
import type { ProviderFailure } from './failure';
import { createMusicBrainzProvider } from './musicbrainz';
import { createBreaker, createSpacer } from './resilience';
import { ProviderUnavailableError, type SongMetadataProvider } from './types';

/** What the add-song screen can offer right now. */
export type ProviderResolution =
  | { kind: 'ready'; provider: SongMetadataProvider; source: ContactSource }
  /** `MUSIC_SEARCH_PROVIDER=none`: online search is switched off (BR-14.9). */
  | { kind: 'disabled' }
  /** No real contact configured yet: an admin can add one under Settings. */
  | { kind: 'not_configured' };

// One spacer and breaker per server instance and contact value, shared by all requests (BR-14.4/8).
const instances = new Map<string, SongMetadataProvider>();

function instanceFor(userAgent: string, baseUrl?: string): SongMetadataProvider {
  const id = `${userAgent}|${baseUrl ?? ''}`;
  const existing = instances.get(id);
  if (existing) return existing;
  const wait = createSpacer(1000);
  const breaker = createBreaker({ threshold: 2, cooldownMs: 60_000 });
  const inner = createMusicBrainzProvider({ userAgent, baseUrl, beforeRequest: wait });
  const guarded = guardProvider(inner, breaker);
  instances.set(id, guarded);
  return guarded;
}

/**
 * Put a provider behind a circuit breaker (BR-14.8). While the breaker is open no request is
 * made; the error then carries the failure that opened it, so the member is told why the search
 * is paused and not only that it is.
 */
export function guardProvider(
  inner: SongMetadataProvider,
  breaker: Pick<ReturnType<typeof createBreaker>, 'canRequest' | 'success' | 'failure'>,
): SongMetadataProvider {
  let last: ProviderFailure | undefined;
  return {
    id: inner.id,
    label: inner.label,
    async search(query, opts) {
      if (!breaker.canRequest()) {
        throw new ProviderUnavailableError('circuit open', { kind: 'paused', last });
      }
      try {
        const result = await inner.search(query, opts);
        breaker.success();
        last = undefined;
        return result;
      } catch (error) {
        breaker.failure();
        last = error instanceof ProviderUnavailableError ? error.failure : { kind: 'connection' };
        throw error;
      }
    },
  };
}

/** Decide which provider to use from the environment first, then the admin-entered setting. */
export async function resolveProvider(
  db: Db,
  env: Pick<Env, 'MUSIC_SEARCH_PROVIDER' | 'MUSICBRAINZ_CONTACT'> &
    Partial<Pick<Env, 'MUSICBRAINZ_BASE_URL'>>,
): Promise<ProviderResolution> {
  if (env.MUSIC_SEARCH_PROVIDER === 'none') return { kind: 'disabled' };
  const stored = await getSetting(db, CONTACT_SETTING_KEY);
  const contact = effectiveContact(env.MUSICBRAINZ_CONTACT, stored);
  if (!contact) return { kind: 'not_configured' };
  return {
    kind: 'ready',
    provider: instanceFor(buildUserAgent(contact.contact), env.MUSICBRAINZ_BASE_URL),
    source: contact.source,
  };
}
