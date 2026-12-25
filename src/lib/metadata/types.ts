import type { ProviderFailure } from './failure';

/**
 * Song-metadata provider contract (ADR-0009, amended by ADR-0017).
 * Results are *candidates*: proposals the member reviews; nothing is saved from here.
 */
export interface SongCandidate {
  title: string;
  artist?: string;
  /** Earliest release year when the source knows it. */
  year?: number;
  genre?: string;
  /** Length of the recording in whole seconds, when the source knows it (BR-03.13). */
  durationSeconds?: number;
  /** The source's own id (for MusicBrainz: the recording id). Informational, never identity. */
  sourceId: string;
}

export interface SongMetadataProvider {
  /** Stable id stored with cache entries and songs, e.g. `musicbrainz`. */
  id: string;
  /** Human label shown next to results. */
  label: string;
  search(query: string, opts: { limit: number; signal: AbortSignal }): Promise<SongCandidate[]>;
}

/**
 * The provider could not answer (timeout, 429/503, network, bad payload, breaker open). Fail soft.
 * `failure` says which of these it was, so the add-song screen can tell the member (BR-14.8).
 */
export class ProviderUnavailableError extends Error {
  readonly failure: ProviderFailure;

  constructor(reason: string, failure: ProviderFailure = { kind: 'connection' }) {
    super(reason);
    this.name = 'ProviderUnavailableError';
    this.failure = failure;
  }
}
