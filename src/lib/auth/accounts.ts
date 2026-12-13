import { randomUUID } from 'node:crypto';
import { and, eq, inArray, ne, count } from 'drizzle-orm';
import type { Clock } from '../clock';
import type { Db } from '../db/types';
import { DomainError } from '../result';
import { placeholderEmail, visibleEmail } from './login-id';
import { hashPassword, verifyPassword } from './password';
import { account, session, user } from './schema';

// The only module (besides the schema and the Better Auth wiring) that touches the auth tables
// (ADR-0004). It speaks Better Auth's storage format: a `user` row plus a `credential` account row
// holding the password hash, so Better Auth's sign-in accepts what we write here.
// All functions accept a transaction handle, so callers can keep multi-table changes atomic.
//
// Login IDs (ADR-0020): every user has one (`user.username`). The email is optional for people,
// but the library needs one, so a member without it is stored with a placeholder address. That
// placeholder is confined to this module: callers see `email: null`, and get an opaque
// `signInEmail` only to hand back to the library's sign-in.

const CREDENTIAL = 'credential';

export interface UserSummary {
  id: string;
  name: string;
  loginId: string;
  /** `null` when the member gave no email address. */
  email: string | null;
}

/** What the sign-in needs once a person has been identified. */
export interface SignInTarget {
  id: string;
  /** The address to pass to the auth library. Not for display: it may be a placeholder. */
  signInEmail: string;
}

const summaryColumns = { id: user.id, name: user.name, loginId: user.username, email: user.email };

function toSummary(row: { id: string; name: string; loginId: string; email: string }): UserSummary {
  return { ...row, email: visibleEmail(row.email) };
}

export async function countUsers(db: Db): Promise<number> {
  const rows = await db.select({ n: count() }).from(user);
  return rows[0]?.n ?? 0;
}

/** `email` must already be normalised (trimmed, lower case). Never matches a placeholder. */
export async function findUserByEmail(db: Db, email: string): Promise<UserSummary | undefined> {
  if (visibleEmail(email) === null) return undefined;
  const rows = await db.select(summaryColumns).from(user).where(eq(user.email, email)).limit(1);
  return rows[0] ? toSummary(rows[0]) : undefined;
}

/** `loginId` must already be normalised (trimmed, lower case). */
export async function findUserByLoginId(db: Db, loginId: string): Promise<UserSummary | undefined> {
  const rows = await db
    .select(summaryColumns)
    .from(user)
    .where(eq(user.username, loginId))
    .limit(1);
  return rows[0] ? toSummary(rows[0]) : undefined;
}

/**
 * Who is signing in? `identifier` is what the person typed, normalised: anything with an "@" is
 * an email address, anything else a login ID (a login ID can never contain "@").
 */
export async function findSignInTarget(
  db: Db,
  identifier: string,
): Promise<SignInTarget | undefined> {
  const byEmail = identifier.includes('@');
  if (byEmail && visibleEmail(identifier) === null) return undefined;
  const rows = await db
    .select({ id: user.id, signInEmail: user.email })
    .from(user)
    .where(byEmail ? eq(user.email, identifier) : eq(user.username, identifier))
    .limit(1);
  return rows[0];
}

export async function getUserSummaries(db: Db, ids: string[]): Promise<Map<string, UserSummary>> {
  if (ids.length === 0) return new Map();
  const rows = await db.select(summaryColumns).from(user).where(inArray(user.id, ids));
  return new Map(rows.map((r) => [r.id, toSummary(r)]));
}

const LOGIN_ID_TAKEN = 'This login ID is already taken.';
const EMAIL_TAKEN = 'An account with this email already exists.';

const taken = (field: 'loginId' | 'email') => {
  const message = field === 'loginId' ? LOGIN_ID_TAKEN : EMAIL_TAKEN;
  return new DomainError('CONFLICT', message, { fieldErrors: { [field]: [message] } });
};

/**
 * The checks below read first and write afterwards, so two people choosing the same login ID or
 * email in the same instant both pass them. The unique constraints then stop the second write;
 * this turns that database error into the same answer the check gives (AC-01.8). Anything else
 * is returned unchanged.
 */
export function identityConflict(error: unknown): unknown {
  type Layer = { code?: unknown; constraint?: unknown; cause?: unknown } | undefined;
  for (let layer = error as Layer; layer; layer = layer.cause as Layer) {
    if (layer.code === '23505') {
      return taken(String(layer.constraint ?? '').includes('email') ? 'email' : 'loginId');
    }
  }
  return error;
}

/** Refuse a login ID or email that another user already has. `exceptUserId`: the user being changed. */
async function assertIdentityFree(
  db: Db,
  input: { loginId: string; email?: string | null },
  exceptUserId?: string,
): Promise<void> {
  const byLoginId = await findUserByLoginId(db, input.loginId);
  if (byLoginId && byLoginId.id !== exceptUserId) {
    throw taken('loginId');
  }
  if (input.email) {
    const byEmail = await findUserByEmail(db, input.email);
    if (byEmail && byEmail.id !== exceptUserId) {
      throw taken('email');
    }
  }
}

/**
 * Create a user with a password credential. `loginId` and `email` must already be normalised;
 * `email` is optional.
 */
export async function createCredentialUser(
  db: Db,
  clock: Clock,
  input: { name: string; loginId: string; email?: string | null; password: string },
): Promise<SignInTarget> {
  await assertIdentityFree(db, input);
  const now = clock.now();
  const userId = randomUUID();
  const signInEmail = input.email || placeholderEmail(userId);
  const passwordHash = await hashPassword(input.password);
  try {
    await db.insert(user).values({
      id: userId,
      name: input.name,
      username: input.loginId,
      email: signInEmail,
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    throw identityConflict(error);
  }
  await db.insert(account).values({
    id: randomUUID(),
    accountId: userId,
    providerId: CREDENTIAL,
    userId,
    password: passwordHash,
    createdAt: now,
    updatedAt: now,
  });
  return { id: userId, signInEmail };
}

/**
 * Set the password of a user: replaces the stored hash, or stores the first one. A member
 * restored from a backup has no credential yet (`createRestoredUser` gives one to the bootstrap
 * admin only), and the reset link an admin issues is how they get one (BR-12.3).
 */
export async function setCredentialPassword(
  db: Db,
  clock: Clock,
  userId: string,
  password: string,
): Promise<void> {
  const passwordHash = await hashPassword(password);
  const now = clock.now();
  const updated = await db
    .update(account)
    .set({ password: passwordHash, updatedAt: now })
    .where(and(eq(account.userId, userId), eq(account.providerId, CREDENTIAL)))
    .returning({ id: account.id });
  if (updated.length > 0) return;

  const [known] = await db.select({ id: user.id }).from(user).where(eq(user.id, userId)).limit(1);
  if (!known) throw new DomainError('NOT_FOUND', 'Account not found.');
  await db.insert(account).values({
    id: randomUUID(),
    accountId: userId,
    providerId: CREDENTIAL,
    userId,
    password: passwordHash,
    createdAt: now,
    updatedAt: now,
  });
}

export async function checkCredentialPassword(
  db: Db,
  userId: string,
  password: string,
): Promise<boolean> {
  const rows = await db
    .select({ hash: account.password })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, CREDENTIAL)))
    .limit(1);
  const hash = rows[0]?.hash;
  if (!hash) return false;
  return verifyPassword({ hash, password });
}

export async function renameUser(
  db: Db,
  clock: Clock,
  userId: string,
  name: string,
): Promise<void> {
  await db.update(user).set({ name, updatedAt: clock.now() }).where(eq(user.id, userId));
}

/**
 * Change what a user signs in with: the login ID, and the email (`null` removes it). Both must
 * already be normalised. Sessions stay valid: they are tied to the user, not to these values.
 */
export async function updateSignInIdentity(
  db: Db,
  clock: Clock,
  userId: string,
  input: { loginId: string; email: string | null },
): Promise<void> {
  await assertIdentityFree(db, input, userId);
  const updated = await db
    .update(user)
    .set({
      username: input.loginId,
      email: input.email ?? placeholderEmail(userId),
      updatedAt: clock.now(),
    })
    .where(eq(user.id, userId))
    .returning({ id: user.id })
    .catch((error: unknown) => {
      throw identityConflict(error);
    });
  if (updated.length === 0) throw new DomainError('NOT_FOUND', 'Account not found.');
}

/** Sign a user out everywhere, optionally keeping one session (identified by its token). */
export async function revokeSessions(db: Db, userId: string, exceptToken?: string): Promise<void> {
  await db
    .delete(session)
    .where(
      exceptToken
        ? and(eq(session.userId, userId), ne(session.token, exceptToken))
        : eq(session.userId, userId),
    );
}

/**
 * Burn about as much time as a real password check, so a sign-in attempt for an unknown or
 * deactivated account cannot be told apart by response time (AC-01.3).
 */
export async function spendPasswordCheckTime(): Promise<void> {
  await hashPassword('timing-equalisation-only');
}

/**
 * Re-create a user from a data export (`db:restore`), keeping the original id so every record
 * that points at the user stays valid. Without `password` the person has no way to sign in until
 * an admin issues a password-reset link.
 */
export async function createRestoredUser(
  db: Db,
  input: {
    id: string;
    name: string;
    loginId: string;
    email: string | null;
    createdAt: Date;
    password?: string;
  },
): Promise<void> {
  await db.insert(user).values({
    id: input.id,
    name: input.name,
    username: input.loginId,
    email: input.email ?? placeholderEmail(input.id),
    emailVerified: false,
    createdAt: input.createdAt,
    updatedAt: input.createdAt,
  });
  if (input.password) {
    await db.insert(account).values({
      id: randomUUID(),
      accountId: input.id,
      providerId: CREDENTIAL,
      userId: input.id,
      password: await hashPassword(input.password),
      createdAt: input.createdAt,
      updatedAt: input.createdAt,
    });
  }
}
