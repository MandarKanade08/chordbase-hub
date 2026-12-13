import { DomainError, type ErrorCode } from '../result';

const STATUS: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION: 400,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

/** HTTP status for an export failure; anything unexpected is a plain 500 without detail. */
export function statusFor(error: unknown): { status: number; message: string } {
  if (error instanceof DomainError) {
    return { status: STATUS[error.code], message: error.message };
  }
  return { status: 500, message: 'The export failed.' };
}

/** `chordbase-hub-<what>-2026-12-10.<ext>` for the Content-Disposition header. */
export function exportFileName(what: string, ext: 'json' | 'csv', now: Date): string {
  return `chordbase-hub-${what}-${now.toISOString().slice(0, 10)}.${ext}`;
}
