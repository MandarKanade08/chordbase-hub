/** Result type returned by every Server Action (spec 05). Expected failures are values, not throws. */
export type ErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'INTERNAL';

export interface ActionError {
  code: ErrorCode;
  message: string;
  fieldErrors?: Record<string, string[]>;
  /** Extra machine-readable context, e.g. duplicate matches for CONFLICT. */
  details?: unknown;
}

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: ActionError };

export const ok = <T>(data: T): ActionResult<T> => ({ ok: true, data });

export function fail(
  code: ErrorCode,
  message: string,
  extra: Pick<ActionError, 'fieldErrors' | 'details'> = {},
): ActionResult<never> {
  return { ok: false, error: { code, message, ...extra } };
}

/** Thrown inside services to short-circuit with a typed error; converted by `toResult`. */
export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly fieldErrors?: Record<string, string[]>;
  readonly details?: unknown;

  constructor(
    code: ErrorCode,
    message: string,
    extra: Pick<ActionError, 'fieldErrors' | 'details'> = {},
  ) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.fieldErrors = extra.fieldErrors;
    this.details = extra.details;
  }
}

/**
 * Run a service call and convert expected failures to a result.
 * Unexpected errors are reported to `onUnexpected` (log without PII) and returned as INTERNAL.
 */
export async function toResult<T>(
  fn: () => Promise<T>,
  onUnexpected: (error: unknown) => void = () => {},
): Promise<ActionResult<T>> {
  try {
    return ok(await fn());
  } catch (error) {
    if (error instanceof DomainError) {
      return fail(error.code, error.message, {
        fieldErrors: error.fieldErrors,
        details: error.details,
      });
    }
    onUnexpected(error);
    return fail('INTERNAL', 'Something went wrong. Please try again.');
  }
}
