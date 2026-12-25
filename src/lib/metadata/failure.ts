// Why an online search could not be answered (BR-14.8). The add-song screen shows the reason, so
// a member is not left guessing and whoever runs the app knows where to look. Pure functions: no
// request data, no member data, only the kind of failure and a short technical code.

export type ProviderFailureKind =
  /** No answer within the time allowed. */
  | 'timeout'
  /** The TLS certificate presented to the server was not trusted (typical behind a proxy that inspects traffic). */
  | 'certificate'
  /** The provider's host name could not be looked up. */
  | 'dns'
  /** Any other failure to reach the provider. */
  | 'connection'
  /** HTTP 429: the provider is limiting requests. */
  | 'rate_limited'
  /** HTTP 502/503/504: the provider is overloaded or down. */
  | 'busy'
  /** HTTP 401/403: the provider refused this client. */
  | 'refused'
  /** Any other HTTP error. */
  | 'http'
  /** An answer that is not what the provider documents. */
  | 'bad_response'
  /** The circuit breaker is open: no request was made (see `last` for what opened it). */
  | 'paused';

export interface ProviderFailure {
  kind: ProviderFailureKind;
  /** For whoever runs the app: `HTTP 503`, `SELF_SIGNED_CERT_IN_CHAIN`. Never personal data. */
  code?: string;
  /** With `paused`: the failure that opened the breaker. */
  last?: ProviderFailure;
}

const CERTIFICATE_CODES = new Set([
  'SELF_SIGNED_CERT_IN_CHAIN',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'CERT_HAS_EXPIRED',
  'CERT_NOT_YET_VALID',
  'CERT_UNTRUSTED',
  'ERR_TLS_CERT_ALTNAME_INVALID',
]);
const DNS_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN']);
const TIMEOUT_CODES = new Set([
  'ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
]);

/** Only codes shaped like `ECONNRESET` are passed on: a code is shown on screen, so it must not be free text. */
const CODE_SHAPE = /^[A-Z][A-Z0-9_]{2,39}$/;

/**
 * The error code of a failed `fetch`. Node reports "fetch failed" and keeps the real reason in
 * `cause` (sometimes one level further down), so the chain is followed a few steps.
 */
function codeOf(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string' && CODE_SHAPE.test(code)) return code;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

/** What went wrong when a request threw instead of answering. */
export function describeFetchFailure(error: unknown): ProviderFailure {
  const name = error instanceof Error ? error.name : '';
  if (name === 'TimeoutError' || name === 'AbortError') return { kind: 'timeout' };
  const code = codeOf(error);
  if (!code) return { kind: 'connection' };
  if (CERTIFICATE_CODES.has(code)) return { kind: 'certificate', code };
  if (DNS_CODES.has(code)) return { kind: 'dns', code };
  if (TIMEOUT_CODES.has(code)) return { kind: 'timeout', code };
  return { kind: 'connection', code };
}

/** What an HTTP status that is not a success means. */
export function describeHttpFailure(status: number): ProviderFailure {
  const code = `HTTP ${status}`;
  if (status === 429) return { kind: 'rate_limited', code };
  if (status === 502 || status === 503 || status === 504) return { kind: 'busy', code };
  if (status === 401 || status === 403) return { kind: 'refused', code };
  return { kind: 'http', code };
}

/** One plain sentence for the add-song screen. `provider` is the provider's label, e.g. "MusicBrainz". */
export function failureMessage(failure: ProviderFailure, provider: string): string {
  switch (failure.kind) {
    case 'timeout':
      return `${provider} did not answer in time.`;
    case 'certificate':
      return `The app could not connect to ${provider} securely: the network it runs on presents a certificate it does not trust, as networks that inspect traffic do.`;
    case 'dns':
      return `The app could not find ${provider} on the internet: it has no connection, or the address is blocked.`;
    case 'connection':
      return `The app could not connect to ${provider}.`;
    case 'rate_limited':
      return `${provider} is limiting requests right now.`;
    case 'busy':
      return `${provider} is busy or down right now.`;
    case 'refused':
      return `${provider} refused the request. An admin can check the contact under Settings.`;
    case 'http':
      return `${provider} answered with an error.`;
    case 'bad_response':
      return `${provider} sent an answer the app could not read.`;
    case 'paused': {
      const pause = 'Online search is paused for a minute because it failed twice in a row.';
      return failure.last ? `${pause} ${failureMessage(failure.last, provider)}` : pause;
    }
  }
}

/** The technical code to show beside the message: the failure's own, or the one that caused a pause. */
export function failureCode(failure: ProviderFailure): string | undefined {
  return failure.code ?? failure.last?.code;
}
