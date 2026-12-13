// Login IDs and the "no email" marker (ADR-0020). Pure helpers: no database, no framework.

/**
 * A login ID: 3 to 30 characters; lowercase letters, digits, dot, hyphen or underscore; starts and
 * ends with a letter or digit. It can never contain "@", so it cannot be mistaken for an email.
 * The same rule is a CHECK constraint on `user.username`.
 */
export const LOGIN_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/;
export const LOGIN_ID_MIN = 3;
export const LOGIN_ID_MAX = 30;

export function normalizeLoginId(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidLoginId(value: string): boolean {
  return LOGIN_ID_PATTERN.test(value);
}

/**
 * The auth library requires every user to have a unique email. A member who gave none gets this
 * address instead: `<user id>@no-email.invalid`. `.invalid` is reserved (RFC 2606) and can never
 * receive mail. The marker never leaves `src/lib/auth`: everywhere else such a member has
 * `email: null`.
 */
export const NO_EMAIL_DOMAIN = 'no-email.invalid';

export function placeholderEmail(userId: string): string {
  return `${userId.toLowerCase()}@${NO_EMAIL_DOMAIN}`;
}

export function isPlaceholderEmail(email: string): boolean {
  return email.toLowerCase().endsWith(`@${NO_EMAIL_DOMAIN}`);
}

/** The email as the rest of the app sees it: `null` for a member who gave none. */
export function visibleEmail(stored: string): string | null {
  return isPlaceholderEmail(stored) ? null : stored;
}

const FALLBACK = 'member';
const BASE_MAX = 24; // leaves room for a number when two people would get the same ID

/**
 * A valid login ID made from an email address or a name: "John.Doe@x.com" -> "john.doe".
 * Used for members who existed before login IDs (the 0005 migration applies the same rule in SQL)
 * and for restoring an old export.
 */
export function loginIdBase(source: string): string {
  const local = source.split('@')[0] ?? '';
  const cleaned = local
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/^[^a-z0-9]+/, '')
    .slice(0, BASE_MAX)
    .replace(/[^a-z0-9]+$/, '');
  return cleaned.length >= LOGIN_ID_MIN ? cleaned : FALLBACK;
}

/** `base`, or `base2`, `base3`… : the first one not in `taken`. Adds the result to `taken`. */
export function uniqueLoginId(base: string, taken: Set<string>): string {
  let candidate = base;
  for (let n = 2; taken.has(candidate); n += 1) candidate = `${base}${n}`;
  taken.add(candidate);
  return candidate;
}
