import { and, asc, count, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { recordActivity } from '@/lib/activity';
import type { Actor } from '@/lib/authz';
import { authorize, requireActor } from '@/lib/authz';
import {
  checkCredentialPassword,
  countUsers,
  createCredentialUser,
  findSignInTarget,
  findUserByEmail,
  getUserSummaries,
  renameUser,
  revokeSessions,
  setCredentialPassword,
  spendPasswordCheckTime,
  updateSignInIdentity,
} from '@/lib/auth/accounts';
import { generateToken, hashToken, safeEqual } from '@/lib/auth/tokens';
import type { Clock } from '@/lib/clock';
import type { Db } from '@/lib/db/types';
import { defineOperation } from '@/lib/operations';
import { consume, rateLimitKey, reset } from '@/lib/rate-limit';
import { DomainError } from '@/lib/result';
import { bandMembers, bands, invitations } from './schema';
import type {
  UpdateBandSettingsInput,
  AcceptInviteInput,
  ChangePasswordInput,
  ResetPasswordInput,
  SetupInput,
  UpdateProfileInput,
  UpdateSignInDetailsInput,
} from './validation';

/** Everything a service needs. `actor` is derived on the server from the session (never client input). */
export interface ServiceCtx {
  db: Db;
  clock: Clock;
  actor: Actor | null;
}

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const SIGN_IN_RULE = { max: 5, windowMs: 15 * 60 * 1000 } as const;
/**
 * A second, wider limit per account whatever the client address is. The per-client limit relies
 * on an address the hosting platform vouches for; where a client can make one up (some self-hosted
 * setups), this still caps the guesses at one account.
 */
export const SIGN_IN_ACCOUNT_RULE = { max: 30, windowMs: 15 * 60 * 1000 } as const;
export const REDEEM_RULE = { max: 20, windowMs: 15 * 60 * 1000 } as const;

const GENERIC_SIGN_IN_ERROR = 'Invalid login ID, email or password.';
const BAD_LINK = 'This link is invalid, expired or has already been used.';

// ---- Operation registry (drives the authorisation matrix test) -------------------------------

export const OPS = {
  setup: defineOperation({ name: 'members.setup', role: 'public', fr: 'FR-01' }),
  checkSignIn: defineOperation({ name: 'members.checkSignIn', role: 'public', fr: 'FR-01' }),
  previewLink: defineOperation({ name: 'members.previewLink', role: 'public', fr: 'FR-02' }),
  acceptInvite: defineOperation({ name: 'members.acceptInvite', role: 'public', fr: 'FR-02' }),
  redeemReset: defineOperation({ name: 'members.redeemReset', role: 'public', fr: 'FR-02' }),
  list: defineOperation({ name: 'members.list', role: 'member', fr: 'FR-02' }),
  updateProfile: defineOperation({ name: 'members.updateProfile', role: 'member', fr: 'FR-02' }),
  updateSignInDetails: defineOperation({
    name: 'members.updateSignInDetails',
    role: 'member',
    fr: 'FR-02',
  }),
  changePassword: defineOperation({ name: 'members.changePassword', role: 'member', fr: 'FR-02' }),
  createInvite: defineOperation({ name: 'members.createInvite', role: 'admin', fr: 'FR-02' }),
  createResetLink: defineOperation({ name: 'members.createResetLink', role: 'admin', fr: 'FR-02' }),
  listLinks: defineOperation({ name: 'members.listLinks', role: 'admin', fr: 'FR-02' }),
  revokeLink: defineOperation({ name: 'members.revokeLink', role: 'admin', fr: 'FR-02' }),
  setRole: defineOperation({ name: 'members.setRole', role: 'admin', fr: 'FR-02' }),
  setActive: defineOperation({ name: 'members.setActive', role: 'admin', fr: 'FR-02' }),
  getBandSettings: defineOperation({ name: 'band.getSettings', role: 'admin', fr: 'FR-12' }),
  updateBandSettings: defineOperation({ name: 'band.updateSettings', role: 'admin', fr: 'FR-12' }),
} as const;

// ---- Membership lookup (used by the request guard) -------------------------------------------

/** The active membership of a signed-in user, or `null` (never a member, or deactivated: BR-01.7). */
export async function resolveActor(db: Db, userId: string): Promise<Actor | null> {
  const rows = await db
    .select({ bandId: bandMembers.bandId, role: bandMembers.role })
    .from(bandMembers)
    .where(and(eq(bandMembers.userId, userId), eq(bandMembers.active, true)))
    .limit(1);
  const row = rows[0];
  return row ? { userId, bandId: row.bandId, role: row.role } : null;
}

/** How a member presents themselves to the band (BR-02.7). */
export interface MemberProfile {
  /** Key of a built-in picture, or null for initials. */
  avatar: string | null;
  instruments: string | null;
  bio: string | null;
}

/** Everything about the signed-in person that pages show: who they are and how they sign in. */
export interface OwnAccount extends MemberProfile {
  id: string;
  name: string;
  loginId: string;
  email: string | null;
}

/** A read helper for the request guard, not an operation: it only ever reads the caller's own row. */
export async function getOwnAccount(db: Db, userId: string): Promise<OwnAccount | null> {
  const [users, rows] = await Promise.all([
    getUserSummaries(db, [userId]),
    db
      .select({
        avatar: bandMembers.avatar,
        instruments: bandMembers.instruments,
        bio: bandMembers.bio,
      })
      .from(bandMembers)
      .where(eq(bandMembers.userId, userId))
      .limit(1),
  ]);
  const summary = users.get(userId);
  if (!summary) return null;
  return { ...summary, ...(rows[0] ?? { avatar: null, instruments: null, bio: null }) };
}

/** The band's name and display time zone (X-9). A read helper, not an operation: callers are already authorised. */
export async function getBandProfile(
  db: Db,
  bandId: string,
): Promise<{ name: string; timeZone: string }> {
  const [row] = await db
    .select({ name: bands.name, timeZone: bands.timeZone })
    .from(bands)
    .where(eq(bands.id, bandId));
  if (!row) throw new DomainError('NOT_FOUND', 'Band not found.');
  return row;
}

// ---- Setup (FR-01) ---------------------------------------------------------------------------

/** `/setup` is open only while no user exists. Creates user, band and admin membership atomically. */
export async function setupBand(
  ctx: ServiceCtx,
  input: SetupInput,
  config: {
    setupToken: string | undefined;
    /** On a hosted deployment setup stays locked until the server has a setup code (BR-01.1). */
    tokenRequired?: boolean;
  },
): Promise<{ userId: string; bandId: string; signInEmail: string }> {
  authorize(ctx.actor, OPS.setup.role);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    // Serialise concurrent first-run submissions.
    await db.execute(sql`select pg_advisory_xact_lock(7201)`);
    if ((await countUsers(db)) > 0) throw new DomainError('NOT_FOUND', 'Not found.');
    if (config.tokenRequired && !config.setupToken) {
      throw new DomainError(
        'FORBIDDEN',
        'Setup is locked: the server has no setup code yet. Set SETUP_TOKEN and redeploy.',
      );
    }
    if (config.setupToken && !safeEqual(input.setupToken ?? '', config.setupToken)) {
      throw new DomainError('FORBIDDEN', 'The setup code is not correct.', {
        fieldErrors: { setupToken: ['The setup code is not correct.'] },
      });
    }
    const created = await createCredentialUser(db, ctx.clock, {
      name: input.name,
      loginId: input.loginId,
      email: input.email,
      password: input.password,
    });
    const userId = created.id;
    const [band] = await db
      .insert(bands)
      .values({ name: input.bandName, timeZone: input.timeZone, createdAt: ctx.clock.now() })
      .returning({ id: bands.id });
    if (!band) throw new Error('band insert returned no row');
    await db
      .insert(bandMembers)
      .values({ bandId: band.id, userId, role: 'admin', joinedAt: ctx.clock.now() });
    return { userId, bandId: band.id, signInEmail: created.signInEmail };
  });
}

/** Whether `/setup` should still be offered (no user exists yet). */
export async function isSetupOpen(db: Db): Promise<boolean> {
  return (await countUsers(db)) === 0;
}

// ---- Sign-in pre-check (FR-01) ---------------------------------------------------------------

/**
 * `subject` is the account when the identifier matched one, otherwise the identifier as typed.
 * Keying on the account means a login ID and an email of the same person share one counter.
 */
export function signInThrottleKey(subject: string, clientKey: string): string {
  return rateLimitKey('signin', subject, clientKey);
}

/** What the sign-in action needs after the pre-check passed. Server-side only. */
export interface SignInTicket {
  /** Opaque: handed to the auth library together with the password. Not for display. */
  signInEmail: string;
  throttleKey: string;
}

/**
 * Runs before the credential check. `identifier` is a login ID or an email (BR-01.8). Throttles
 * by account + client (BR-01.5) and refuses deactivated or unknown accounts with the same generic
 * error as a wrong password (AC-01.3).
 */
export async function checkSignIn(
  ctx: ServiceCtx,
  input: { identifier: string; clientKey: string },
): Promise<SignInTicket> {
  authorize(ctx.actor, OPS.checkSignIn.role);
  const found = await findSignInTarget(ctx.db, input.identifier);
  const throttleKey = signInThrottleKey(
    found ? `user:${found.id}` : input.identifier,
    input.clientKey,
  );
  let limit = await consume(ctx.db, ctx.clock, throttleKey, SIGN_IN_RULE);
  if (limit.allowed && found) {
    limit = await consume(
      ctx.db,
      ctx.clock,
      rateLimitKey('signin-account', found.id),
      SIGN_IN_ACCOUNT_RULE,
    );
  }
  if (!limit.allowed) {
    throw new DomainError(
      'RATE_LIMITED',
      `Too many attempts. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minute(s).`,
    );
  }
  const actor = found ? await resolveActor(ctx.db, found.id) : null;
  if (!found || !actor) {
    await spendPasswordCheckTime();
    throw new DomainError('UNAUTHENTICATED', GENERIC_SIGN_IN_ERROR);
  }
  return { signInEmail: found.signInEmail, throttleKey };
}

/** After a successful sign-in the failure counter starts over. Internal: not a Server Action. */
export async function clearSignInThrottle(db: Db, throttleKey: string): Promise<void> {
  await reset(db, throttleKey);
}

// ---- Links: invitations and password resets (FR-02) ------------------------------------------

type LinkRow = typeof invitations.$inferSelect;

function isUsable(link: LinkRow, now: Date): boolean {
  return !link.usedAt && !link.revokedAt && link.expiresAt.getTime() > now.getTime();
}

async function throttleRedeem(ctx: ServiceCtx, clientKey: string): Promise<void> {
  const result = await consume(ctx.db, ctx.clock, rateLimitKey('redeem', clientKey), REDEEM_RULE);
  if (!result.allowed) {
    throw new DomainError('RATE_LIMITED', 'Too many attempts. Please try again later.');
  }
}

async function findLink(db: Db, token: string, lock = false): Promise<LinkRow | undefined> {
  const query = db
    .select()
    .from(invitations)
    .where(eq(invitations.tokenHash, hashToken(token)))
    .limit(1);
  const rows = await (lock ? query.for('update') : query);
  return rows[0];
}

async function countPendingInvites(db: Db, bandId: string, now: Date): Promise<number> {
  const rows = await db
    .select({ n: count() })
    .from(invitations)
    .where(
      and(
        eq(invitations.bandId, bandId),
        eq(invitations.kind, 'invite'),
        isNull(invitations.usedAt),
        isNull(invitations.revokedAt),
        gt(invitations.expiresAt, now),
      ),
    );
  return rows[0]?.n ?? 0;
}

async function countActiveMembers(db: Db, bandId: string): Promise<number> {
  const rows = await db
    .select({ n: count() })
    .from(bandMembers)
    .where(and(eq(bandMembers.bandId, bandId), eq(bandMembers.active, true)));
  return rows[0]?.n ?? 0;
}

async function getMemberLimit(db: Db, bandId: string): Promise<number> {
  const rows = await db
    .select({ limit: bands.memberLimit })
    .from(bands)
    .where(eq(bands.id, bandId))
    .limit(1);
  return rows[0]?.limit ?? 0;
}

/** Admin creates an invite. The raw token is returned once and never stored (BR-02.1). */
export async function createInvite(
  ctx: ServiceCtx,
  input: { email?: string },
): Promise<{ id: string; token: string; expiresAt: Date }> {
  const actor = requireActor(ctx.actor, OPS.createInvite.role);
  const now = ctx.clock.now();
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    // The same lock as reactivating a member and changing the limit: the count below and the
    // insert cannot interleave with another invite (BR-02.2).
    await db.execute(sql`select pg_advisory_xact_lock(7202)`);
    const [active, pending, limit] = await Promise.all([
      countActiveMembers(db, actor.bandId),
      countPendingInvites(db, actor.bandId, now),
      getMemberLimit(db, actor.bandId),
    ]);
    if (active + pending >= limit) {
      throw new DomainError(
        'CONFLICT',
        `The band is limited to ${limit} members (active members plus pending invites). ` +
          'Revoke an invite or deactivate a member first.',
      );
    }
    if (input.email && (await findUserByEmail(db, input.email))) {
      throw new DomainError('CONFLICT', 'Someone with this email already has an account.', {
        fieldErrors: { email: ['Someone with this email already has an account.'] },
      });
    }
    const token = generateToken();
    const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);
    const [row] = await db
      .insert(invitations)
      .values({
        bandId: actor.bandId,
        kind: 'invite',
        tokenHash: hashToken(token),
        email: input.email ?? null,
        role: 'member',
        expiresAt,
        createdBy: actor.userId,
        createdAt: now,
      })
      .returning({ id: invitations.id });
    if (!row) throw new Error('invitation insert returned no row');
    return { id: row.id, token, expiresAt };
  });
}

/** Admin creates a password-reset link for a member (BR-02.6). Replaces older pending resets. */
export async function createResetLink(
  ctx: ServiceCtx,
  input: { userId: string },
): Promise<{ id: string; token: string; expiresAt: Date }> {
  const actor = requireActor(ctx.actor, OPS.createResetLink.role);
  const now = ctx.clock.now();
  const target = await findMembership(ctx.db, actor.bandId, input.userId);
  if (!target?.active) throw new DomainError('NOT_FOUND', 'Member not found.');

  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    await db
      .update(invitations)
      .set({ revokedAt: now })
      .where(
        and(
          eq(invitations.targetUserId, input.userId),
          eq(invitations.kind, 'password_reset'),
          isNull(invitations.usedAt),
          isNull(invitations.revokedAt),
        ),
      );
    const token = generateToken();
    const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);
    const [row] = await db
      .insert(invitations)
      .values({
        bandId: actor.bandId,
        kind: 'password_reset',
        tokenHash: hashToken(token),
        targetUserId: input.userId,
        role: target.role,
        expiresAt,
        createdBy: actor.userId,
        createdAt: now,
      })
      .returning({ id: invitations.id });
    if (!row) throw new Error('reset insert returned no row');
    return { id: row.id, token, expiresAt };
  });
}

export interface LinkSummary {
  id: string;
  kind: 'invite' | 'password_reset';
  email: string | null;
  targetName: string | null;
  expiresAt: Date;
  createdAt: Date;
}

/** Pending (usable) links of the band. Never includes tokens or hashes. */
export async function listLinks(ctx: ServiceCtx): Promise<LinkSummary[]> {
  const actor = requireActor(ctx.actor, OPS.listLinks.role);
  const now = ctx.clock.now();
  const rows = await ctx.db
    .select()
    .from(invitations)
    .where(
      and(
        eq(invitations.bandId, actor.bandId),
        isNull(invitations.usedAt),
        isNull(invitations.revokedAt),
        gt(invitations.expiresAt, now),
      ),
    )
    .orderBy(desc(invitations.createdAt));
  const names = await getUserSummaries(
    ctx.db,
    rows.flatMap((r) => (r.targetUserId ? [r.targetUserId] : [])),
  );
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    email: r.email,
    targetName: r.targetUserId ? (names.get(r.targetUserId)?.name ?? null) : null,
    expiresAt: r.expiresAt,
    createdAt: r.createdAt,
  }));
}

export async function revokeLink(ctx: ServiceCtx, input: { id: string }): Promise<void> {
  const actor = requireActor(ctx.actor, OPS.revokeLink.role);
  const updated = await ctx.db
    .update(invitations)
    .set({ revokedAt: ctx.clock.now() })
    .where(
      and(
        eq(invitations.id, input.id),
        eq(invitations.bandId, actor.bandId),
        isNull(invitations.usedAt),
        isNull(invitations.revokedAt),
      ),
    )
    .returning({ id: invitations.id });
  if (updated.length === 0) throw new DomainError('NOT_FOUND', 'Link not found.');
}

export interface LinkPreview {
  kind: 'invite' | 'password_reset';
  bandName: string;
  /** Invites: the address the invitee must use, if the admin set one. */
  email: string | null;
  /** Resets: whose password is being reset, and the login ID they sign in with afterwards. */
  memberName: string | null;
  memberLoginId: string | null;
}

/** Lets the landing page show what a link is for. Reveals nothing about invalid links. */
export async function previewLink(
  ctx: ServiceCtx,
  input: { token: string; clientKey: string },
): Promise<LinkPreview> {
  authorize(ctx.actor, OPS.previewLink.role);
  await throttleRedeem(ctx, input.clientKey);
  const link = await findLink(ctx.db, input.token);
  if (!link || !isUsable(link, ctx.clock.now())) throw new DomainError('NOT_FOUND', BAD_LINK);
  const [bandRows, names] = await Promise.all([
    ctx.db.select({ name: bands.name }).from(bands).where(eq(bands.id, link.bandId)).limit(1),
    getUserSummaries(ctx.db, link.targetUserId ? [link.targetUserId] : []),
  ]);
  return {
    kind: link.kind,
    bandName: bandRows[0]?.name ?? '',
    email: link.email,
    memberName: link.targetUserId ? (names.get(link.targetUserId)?.name ?? null) : null,
    memberLoginId: link.targetUserId ? (names.get(link.targetUserId)?.loginId ?? null) : null,
  };
}

/** The invitee registers (US-02.2). Single use; the new member joins with the invited role. */
export async function acceptInvite(
  ctx: ServiceCtx,
  input: AcceptInviteInput & { clientKey: string },
): Promise<{ userId: string; signInEmail: string }> {
  authorize(ctx.actor, OPS.acceptInvite.role);
  await throttleRedeem(ctx, input.clientKey);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const link = await findLink(db, input.token, true);
    if (!link || link.kind !== 'invite' || !isUsable(link, ctx.clock.now())) {
      throw new DomainError('NOT_FOUND', BAD_LINK);
    }
    if (link.email && link.email !== input.email) {
      throw new DomainError('VALIDATION', 'Use the email address this invitation was sent to.', {
        fieldErrors: { email: ['Use the email address this invitation was sent to.'] },
      });
    }
    const created = await createCredentialUser(db, ctx.clock, {
      name: input.name,
      loginId: input.loginId,
      email: input.email,
      password: input.password,
    });
    const userId = created.id;
    await db
      .insert(bandMembers)
      .values({ bandId: link.bandId, userId, role: link.role, joinedAt: ctx.clock.now() });
    await db
      .update(invitations)
      .set({ usedAt: ctx.clock.now() })
      .where(eq(invitations.id, link.id));
    await recordActivity(
      db,
      ctx.clock,
      { userId, bandId: link.bandId, role: link.role },
      {
        verb: 'member.joined',
        entityType: 'member',
        entityId: userId,
        summary: (name) => `${name} joined the band`,
      },
    );
    return { userId, signInEmail: created.signInEmail };
  });
}

/** A member sets a new password through an admin-issued reset link. Signs them out everywhere. */
export async function redeemReset(
  ctx: ServiceCtx,
  input: ResetPasswordInput & { clientKey: string },
): Promise<{ userId: string }> {
  authorize(ctx.actor, OPS.redeemReset.role);
  await throttleRedeem(ctx, input.clientKey);
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const link = await findLink(db, input.token, true);
    if (
      !link ||
      link.kind !== 'password_reset' ||
      !link.targetUserId ||
      !isUsable(link, ctx.clock.now())
    ) {
      throw new DomainError('NOT_FOUND', BAD_LINK);
    }
    const member = await findMembership(db, link.bandId, link.targetUserId);
    if (!member?.active) throw new DomainError('NOT_FOUND', BAD_LINK);
    await setCredentialPassword(db, ctx.clock, link.targetUserId, input.password);
    await revokeSessions(db, link.targetUserId);
    await db
      .update(invitations)
      .set({ usedAt: ctx.clock.now() })
      .where(eq(invitations.id, link.id));
    return { userId: link.targetUserId };
  });
}

// ---- Members (FR-02) -------------------------------------------------------------------------

async function findMembership(db: Db, bandId: string, userId: string) {
  const rows = await db
    .select()
    .from(bandMembers)
    .where(and(eq(bandMembers.bandId, bandId), eq(bandMembers.userId, userId)))
    .limit(1);
  return rows[0];
}

export interface MemberSummary extends MemberProfile {
  userId: string;
  name: string;
  role: 'admin' | 'member';
  active: boolean;
  joinedAt: Date;
  /** What the member signs in with: visible to admins only (`null` for everyone else). */
  loginId: string | null;
  email: string | null;
}

export async function listMembers(ctx: ServiceCtx): Promise<MemberSummary[]> {
  const actor = requireActor(ctx.actor, OPS.list.role);
  const rows = await ctx.db
    .select()
    .from(bandMembers)
    .where(eq(bandMembers.bandId, actor.bandId))
    .orderBy(asc(bandMembers.joinedAt));
  const users = await getUserSummaries(
    ctx.db,
    rows.map((r) => r.userId),
  );
  return rows.map((r) => ({
    userId: r.userId,
    name: users.get(r.userId)?.name ?? 'Unknown',
    role: r.role,
    active: r.active,
    joinedAt: r.joinedAt,
    avatar: r.avatar,
    instruments: r.instruments,
    bio: r.bio,
    loginId: actor.role === 'admin' ? (users.get(r.userId)?.loginId ?? null) : null,
    email: actor.role === 'admin' ? (users.get(r.userId)?.email ?? null) : null,
  }));
}

async function countActiveAdmins(db: Db, bandId: string): Promise<number> {
  const rows = await db
    .select({ n: count() })
    .from(bandMembers)
    .where(
      and(
        eq(bandMembers.bandId, bandId),
        eq(bandMembers.active, true),
        eq(bandMembers.role, 'admin'),
      ),
    );
  return rows[0]?.n ?? 0;
}

const LAST_ADMIN = 'The band must keep at least one active admin.';

/** Promote or demote a member (BR-02.5: never leaves the band without an active admin). */
export async function setRole(
  ctx: ServiceCtx,
  input: { userId: string; role: 'admin' | 'member' },
): Promise<void> {
  const actor = requireActor(ctx.actor, OPS.setRole.role);
  await ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    await db.execute(sql`select pg_advisory_xact_lock(7202)`);
    const target = await findMembership(db, actor.bandId, input.userId);
    if (!target) throw new DomainError('NOT_FOUND', 'Member not found.');
    if (target.role === input.role) return;
    if (
      input.role === 'member' &&
      target.active &&
      (await countActiveAdmins(db, actor.bandId)) <= 1
    ) {
      throw new DomainError('CONFLICT', LAST_ADMIN);
    }
    await db
      .update(bandMembers)
      .set({ role: input.role })
      .where(and(eq(bandMembers.bandId, actor.bandId), eq(bandMembers.userId, input.userId)));
    await logMemberChange(db, ctx, actor, input.userId, 'member.role_changed', (who, by) =>
      input.role === 'admin' ? `${by} made ${who} an admin` : `${by} made ${who} a regular member`,
    );
  });
}

/** Deactivate or reactivate a member. Their records stay (BR-02.4); deactivation ends sessions. */
export async function setActive(
  ctx: ServiceCtx,
  input: { userId: string; active: boolean },
): Promise<void> {
  const actor = requireActor(ctx.actor, OPS.setActive.role);
  await ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    await db.execute(sql`select pg_advisory_xact_lock(7202)`);
    const target = await findMembership(db, actor.bandId, input.userId);
    if (!target) throw new DomainError('NOT_FOUND', 'Member not found.');
    if (target.active === input.active) return;
    if (!input.active) {
      if (target.role === 'admin' && (await countActiveAdmins(db, actor.bandId)) <= 1) {
        throw new DomainError('CONFLICT', LAST_ADMIN);
      }
    } else {
      const [active, pending, limit] = await Promise.all([
        countActiveMembers(db, actor.bandId),
        countPendingInvites(db, actor.bandId, ctx.clock.now()),
        getMemberLimit(db, actor.bandId),
      ]);
      if (active + pending >= limit) {
        throw new DomainError('CONFLICT', `The band is limited to ${limit} members.`);
      }
    }
    await db
      .update(bandMembers)
      .set({ active: input.active })
      .where(and(eq(bandMembers.bandId, actor.bandId), eq(bandMembers.userId, input.userId)));
    if (!input.active) {
      await revokeSessions(db, input.userId);
      // Links this member created and still holds must not be a way back in (BR-02.4).
      await db
        .update(invitations)
        .set({ revokedAt: ctx.clock.now() })
        .where(
          and(
            eq(invitations.bandId, actor.bandId),
            eq(invitations.createdBy, input.userId),
            isNull(invitations.usedAt),
            isNull(invitations.revokedAt),
          ),
        );
    }
    await logMemberChange(
      db,
      ctx,
      actor,
      input.userId,
      input.active ? 'member.reactivated' : 'member.deactivated',
      (who, by) => (input.active ? `${by} reactivated ${who}` : `${by} deactivated ${who}`),
    );
  });
}

async function logMemberChange(
  db: Db,
  ctx: ServiceCtx,
  actor: Actor,
  userId: string,
  verb: string,
  text: (member: string, actorName: string) => string,
): Promise<void> {
  const who = (await getUserSummaries(db, [userId])).get(userId)?.name ?? 'a member';
  await recordActivity(db, ctx.clock, actor, {
    verb,
    entityType: 'member',
    entityId: userId,
    summary: (name) => text(who, name),
  });
}

// ---- Band settings (FR-12) -------------------------------------------------------------------

export interface BandSettings {
  name: string;
  timeZone: string;
  memberLimit: number;
  /** Active members and unused invitations: what the limit counts (BR-02.5). */
  activeMembers: number;
  pendingInvites: number;
}

export async function getBandSettings(ctx: ServiceCtx): Promise<BandSettings> {
  const actor = requireActor(ctx.actor, OPS.getBandSettings.role);
  const [profile, memberLimit, activeMembers, pendingInvites] = await Promise.all([
    getBandProfile(ctx.db, actor.bandId),
    getMemberLimit(ctx.db, actor.bandId),
    countActiveMembers(ctx.db, actor.bandId),
    countPendingInvites(ctx.db, actor.bandId, ctx.clock.now()),
  ]);
  return { ...profile, memberLimit, activeMembers, pendingInvites };
}

/**
 * Rename the band, change its display time zone or the member limit. The limit cannot go below
 * what is already in use. Stored event times are instants, so a new time zone only changes how
 * they are shown and how newly typed times are read (X-9).
 */
export async function updateBandSettings(
  ctx: ServiceCtx,
  input: UpdateBandSettingsInput,
): Promise<BandSettings> {
  const actor = requireActor(ctx.actor, OPS.updateBandSettings.role);
  await ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    // Same lock as invites, so the limit check and the count cannot race.
    await db.execute(sql`select pg_advisory_xact_lock(7202)`);
    const [active, pending] = await Promise.all([
      countActiveMembers(db, actor.bandId),
      countPendingInvites(db, actor.bandId, ctx.clock.now()),
    ]);
    if (input.memberLimit < active + pending) {
      throw new DomainError(
        'CONFLICT',
        `${active} member(s) and ${pending} open invitation(s) already count. Deactivate members or revoke invitations first, or choose a higher limit.`,
        { fieldErrors: { memberLimit: ['The limit is below the number already in use.'] } },
      );
    }
    await db
      .update(bands)
      .set({ name: input.name, timeZone: input.timeZone, memberLimit: input.memberLimit })
      .where(eq(bands.id, actor.bandId));
    await recordActivity(db, ctx.clock, actor, {
      verb: 'band.updated',
      entityType: 'band',
      entityId: actor.bandId,
      summary: (name) => `${name} changed the band settings`,
    });
  });
  return getBandSettings(ctx);
}

// ---- Own profile (FR-02) ---------------------------------------------------------------------

/** Change how the caller appears to the band: name, picture, instruments, bio (BR-02.7). */
export async function updateProfile(ctx: ServiceCtx, input: UpdateProfileInput): Promise<void> {
  const actor = requireActor(ctx.actor, OPS.updateProfile.role);
  await ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    await renameUser(db, ctx.clock, actor.userId, input.name);
    await db
      .update(bandMembers)
      .set({
        avatar: input.avatar ?? null,
        instruments: input.instruments ?? null,
        bio: input.bio ?? null,
      })
      .where(and(eq(bandMembers.bandId, actor.bandId), eq(bandMembers.userId, actor.userId)));
  });
}

/**
 * Change what the caller signs in with (BR-01.8): the login ID, and the optional email (blank
 * removes it). Both must be free. The caller stays signed in.
 */
export async function updateSignInDetails(
  ctx: ServiceCtx,
  input: UpdateSignInDetailsInput,
): Promise<void> {
  const actor = requireActor(ctx.actor, OPS.updateSignInDetails.role);
  await updateSignInIdentity(ctx.db, ctx.clock, actor.userId, {
    loginId: input.loginId,
    email: input.email ?? null,
  });
}

/** Change own password. Other sessions end; the current one (by token) stays signed in. */
export async function changePassword(
  ctx: ServiceCtx,
  input: ChangePasswordInput & { keepSessionToken?: string },
): Promise<void> {
  const actor = requireActor(ctx.actor, OPS.changePassword.role);
  const matches = await checkCredentialPassword(ctx.db, actor.userId, input.currentPassword);
  if (!matches) {
    throw new DomainError('VALIDATION', 'Your current password is not correct.', {
      fieldErrors: { currentPassword: ['Your current password is not correct.'] },
    });
  }
  await ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    await setCredentialPassword(db, ctx.clock, actor.userId, input.newPassword);
    await revokeSessions(db, actor.userId, input.keepSessionToken);
  });
}
