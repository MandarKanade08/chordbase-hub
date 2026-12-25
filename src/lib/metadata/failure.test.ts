import { describe, expect, it } from 'vitest';
import {
  describeFetchFailure,
  describeHttpFailure,
  failureCode,
  failureMessage,
  type ProviderFailure,
  type ProviderFailureKind,
} from './failure';

/** A failed `fetch` as Node reports it: "fetch failed", with the real reason in `cause`. */
function fetchFailed(code: string, depth = 1): Error {
  let cause: unknown = Object.assign(new Error('inner'), { code });
  for (let i = 1; i < depth; i += 1) cause = Object.assign(new Error('wrapped'), { cause });
  return Object.assign(new TypeError('fetch failed'), { cause });
}

describe('describeFetchFailure (BR-14.8)', () => {
  it('knows a timeout by the name of the error', () => {
    const timeout = Object.assign(new Error('The operation timed out'), { name: 'TimeoutError' });
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    expect(describeFetchFailure(timeout)).toEqual({ kind: 'timeout' });
    expect(describeFetchFailure(abort)).toEqual({ kind: 'timeout' });
  });

  it.each([
    ['SELF_SIGNED_CERT_IN_CHAIN', 'certificate'],
    ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'certificate'],
    ['CERT_HAS_EXPIRED', 'certificate'],
    ['ERR_TLS_CERT_ALTNAME_INVALID', 'certificate'],
    ['ENOTFOUND', 'dns'],
    ['EAI_AGAIN', 'dns'],
    ['ETIMEDOUT', 'timeout'],
    ['UND_ERR_CONNECT_TIMEOUT', 'timeout'],
    ['ECONNREFUSED', 'connection'],
    ['ECONNRESET', 'connection'],
  ] as const)('%s is a %s failure', (code, kind) => {
    expect(describeFetchFailure(fetchFailed(code))).toEqual({ kind, code });
  });

  it('finds the code a few levels down, and not further', () => {
    expect(describeFetchFailure(fetchFailed('ENOTFOUND', 3))).toEqual({
      kind: 'dns',
      code: 'ENOTFOUND',
    });
    expect(describeFetchFailure(fetchFailed('ENOTFOUND', 6))).toEqual({ kind: 'connection' });
  });

  it('passes on only codes shaped like codes: nothing free-form reaches the screen', () => {
    for (const code of ['lower_case', 'Has Spaces', 'A', '<script>', 'X'.repeat(60), '']) {
      expect(describeFetchFailure(fetchFailed(code)), code).toEqual({ kind: 'connection' });
    }
    expect(describeFetchFailure(Object.assign(new Error('x'), { code: 42 }))).toEqual({
      kind: 'connection',
    });
  });

  it('copes with anything that is thrown', () => {
    for (const thrown of [null, undefined, 'text', 7, {}, new Error('plain')]) {
      expect(describeFetchFailure(thrown)).toEqual({ kind: 'connection' });
    }
  });
});

describe('describeHttpFailure', () => {
  it.each([
    [429, 'rate_limited'],
    [502, 'busy'],
    [503, 'busy'],
    [504, 'busy'],
    [401, 'refused'],
    [403, 'refused'],
    [404, 'http'],
    [500, 'http'],
  ] as const)('HTTP %i is %s', (status, kind) => {
    expect(describeHttpFailure(status)).toEqual({ kind, code: `HTTP ${status}` });
  });
});

describe('failureMessage and failureCode', () => {
  const kinds: ProviderFailureKind[] = [
    'timeout',
    'certificate',
    'dns',
    'connection',
    'rate_limited',
    'busy',
    'refused',
    'http',
    'bad_response',
    'paused',
  ];

  it('has one plain sentence for every kind, naming the provider', () => {
    const seen = new Set<string>();
    for (const kind of kinds) {
      const message = failureMessage({ kind }, 'MusicBrainz');
      expect(message, kind).toMatch(/[.]$/);
      if (kind !== 'paused') expect(message, kind).toContain('MusicBrainz');
      seen.add(message);
    }
    expect(seen.size).toBe(kinds.length);
  });

  it('says what paused the search, with that failure’s code', () => {
    const paused: ProviderFailure = {
      kind: 'paused',
      last: { kind: 'certificate', code: 'SELF_SIGNED_CERT_IN_CHAIN' },
    };
    expect(failureMessage(paused, 'MusicBrainz')).toBe(
      `Online search is paused for a minute because it failed twice in a row. ${failureMessage(
        { kind: 'certificate' },
        'MusicBrainz',
      )}`,
    );
    expect(failureCode(paused)).toBe('SELF_SIGNED_CERT_IN_CHAIN');
    expect(failureCode({ kind: 'paused' })).toBeUndefined();
    expect(failureCode({ kind: 'busy', code: 'HTTP 503' })).toBe('HTTP 503');
  });
});
