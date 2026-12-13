import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { countUsers } from '@/lib/auth/accounts';
import { hashToken } from '@/lib/auth/tokens';
import { DomainError } from '@/lib/result';
import { PASSWORD, createWorld, type World } from '@/test/members';
import { rowsOf } from '@/test/pglite';
import { bandMembers, invitations } from './schema';
import {
  INVITE_TTL_MS,
  SIGN_IN_ACCOUNT_RULE,
  acceptInvite,
  changePassword,
  checkSignIn,
  clearSignInThrottle,
  createInvite,
  createResetLink,
  getOwnAccount,
  isSetupOpen,
  listLinks,
  listMembers,
  previewLink,
  redeemReset,
  resolveActor,
  revokeLink,
  setActive,
  setRole,
  setupBand,
  updateProfile,
  updateSignInDetails,
} from './service';

let w: World;
beforeEach(async () => {
  w = await createWorld();
});
afterEach(async () => {
  await w.close();
});

const rejects = async (promise: Promise<unknown>, code: string, message?: RegExp) => {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  expect((error as DomainError).code).toBe(code);
  if (message) expect((error as DomainError).message).toMatch(message);
};

describe('setupBand (FR-01, AC-01.1, AC-01.2)', () => {
  it('creates user, band and admin membership atomically and closes setup', async () => {
    expect(await countUsers(w.db)).toBe(1);
    expect(await resolveActor(w.db, w.admin.userId)).toEqual(w.admin);
    expect(await isSetupOpen(w.db)).toBe(false);
  });

  it('is not found once a user exists', async () => {
    await rejects(
      setupBand(
        w.ctx(null),
        {
          bandName: 'Other',
          timeZone: 'UTC',
          name: 'Eve',
          loginId: 'eve',
          email: 'eve@example.com',
          password: PASSWORD,
        },
        { setupToken: undefined },
      ),
      'NOT_FOUND',
    );
    expect(await countUsers(w.db)).toBe(1);
  });

  it('requires the setup code when one is configured, and creates nothing on failure', async () => {
    const { createTestDb } = await import('@/test/pglite');
    const fresh = await createTestDb();
    try {
      const ctx = { db: fresh.db, clock: w.clock, actor: null };
      const input = {
        bandName: 'B',
        timeZone: 'UTC',
        name: 'N',
        loginId: 'nina',
        email: 'n@example.com',
        password: PASSWORD,
      };
      await rejects(
        setupBand(ctx, { ...input, setupToken: 'nope' }, { setupToken: 's3cret' }),
        'FORBIDDEN',
      );
      await rejects(setupBand(ctx, input, { setupToken: 's3cret' }), 'FORBIDDEN');
      expect(await countUsers(fresh.db)).toBe(0);
      expect(await isSetupOpen(fresh.db)).toBe(true);
      await setupBand(ctx, { ...input, setupToken: 's3cret' }, { setupToken: 's3cret' });
      expect(await countUsers(fresh.db)).toBe(1);
    } finally {
      await fresh.close();
    }
  });
});

describe('sign-in pre-check (BR-01.5, AC-01.3, AC-01.4)', () => {
  const attempt = (identifier: string, clientKey = 'ip-1') =>
    checkSignIn(w.ctx(null), { identifier, clientKey });

  it('accepts an active member', async () => {
    await expect(attempt('ada@example.com')).resolves.toMatchObject({
      signInEmail: 'ada@example.com',
    });
  });

  it('gives the same generic error for unknown and deactivated accounts', async () => {
    const member = await w.addMember('bo@example.com');
    await setActive(w.ctx(w.admin), { userId: member.userId, active: false });
    const unknown = await attempt('ghost@example.com').catch((e: DomainError) => e);
    const deactivated = await attempt('bo@example.com').catch((e: DomainError) => e);
    expect((unknown as DomainError).code).toBe('UNAUTHENTICATED');
    expect((deactivated as DomainError).message).toBe((unknown as DomainError).message);
  });

  it('rate-limits repeated attempts and lifts the limit after the window or a success', async () => {
    for (let i = 0; i < 5; i++) await attempt('ada@example.com');
    await rejects(attempt('ada@example.com'), 'RATE_LIMITED', /Too many attempts/);
    // other client is unaffected
    await expect(attempt('ada@example.com', 'ip-2')).resolves.toBeDefined();
    w.clock.advance(16 * 60 * 1000);
    const ticket = await attempt('ada@example.com');
    for (let i = 0; i < 4; i++) await attempt('ada@example.com');
    await clearSignInThrottle(w.db, ticket.throttleKey);
    await expect(attempt('ada@example.com')).resolves.toBeDefined();
  }, 20000);
});

describe('invitations (FR-02, AC-02.1, AC-02.2, AC-02.5)', () => {
  it('stores only the token hash and registers the invitee as a member, once', async () => {
    const invite = await createInvite(w.ctx(w.admin), { email: 'bo@example.com' });
    const [row] = await w.db.select().from(invitations).where(eq(invitations.id, invite.id));
    expect(row?.tokenHash).toBe(hashToken(invite.token));
    expect(JSON.stringify(row)).not.toContain(invite.token);
    expect(invite.expiresAt.getTime()).toBe(w.clock.now().getTime() + INVITE_TTL_MS);

    const input = {
      token: invite.token,
      name: 'Bo',
      loginId: 'bo.b',
      email: 'bo@example.com',
      password: PASSWORD,
      clientKey: 'c',
    };
    const { userId } = await acceptInvite(w.ctx(null), input);
    expect(await resolveActor(w.db, userId)).toMatchObject({ role: 'member', bandId: w.band });
    await rejects(acceptInvite(w.ctx(null), input), 'NOT_FOUND', /invalid, expired/);
  });

  it('refuses expired, revoked and unknown links with the same message', async () => {
    const expired = await createInvite(w.ctx(w.admin), {});
    const revoked = await createInvite(w.ctx(w.admin), {});
    await revokeLink(w.ctx(w.admin), { id: revoked.id });
    w.clock.advance(INVITE_TTL_MS + 1000);
    const base = {
      name: 'X',
      loginId: 'xavier',
      email: 'x@example.com',
      password: PASSWORD,
      clientKey: 'c',
    };
    for (const token of [expired.token, revoked.token, 'unknown-token-unknown-token']) {
      await rejects(acceptInvite(w.ctx(null), { ...base, token }), 'NOT_FOUND', /invalid, expired/);
    }
  });

  it('requires the invited email when one was set (BR-02.3)', async () => {
    const invite = await createInvite(w.ctx(w.admin), { email: 'bo@example.com' });
    await rejects(
      acceptInvite(w.ctx(null), {
        token: invite.token,
        name: 'Bo',
        loginId: 'bo.b',
        email: 'someone-else@example.com',
        password: PASSWORD,
        clientKey: 'c',
      }),
      'VALIDATION',
    );
  });

  it('rejects an email that already has an account, without consuming the invite', async () => {
    const invite = await createInvite(w.ctx(w.admin), {});
    const attempt = {
      token: invite.token,
      name: 'Ada2',
      loginId: 'ada2',
      password: PASSWORD,
      clientKey: 'c',
    };
    await rejects(acceptInvite(w.ctx(null), { ...attempt, email: 'ada@example.com' }), 'CONFLICT');
    await expect(
      acceptInvite(w.ctx(null), { ...attempt, email: 'fresh@example.com' }),
    ).resolves.toBeDefined();
  });

  it('enforces the band member limit across members and pending invites (BR-02.2)', async () => {
    await w.db.execute(
      (await import('drizzle-orm')).sql`update bands set member_limit = 3 where id = ${w.band}`,
    );
    await createInvite(w.ctx(w.admin), {});
    await createInvite(w.ctx(w.admin), {});
    await rejects(createInvite(w.ctx(w.admin), {}), 'CONFLICT', /limited to 3/);
  });

  it('refuses an invite for an address that already has an account', async () => {
    await rejects(createInvite(w.ctx(w.admin), { email: 'ada@example.com' }), 'CONFLICT');
  });

  it('lists pending links without secrets and lets the admin revoke them', async () => {
    const invite = await createInvite(w.ctx(w.admin), { email: 'bo@example.com' });
    const links = await listLinks(w.ctx(w.admin));
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ id: invite.id, kind: 'invite', email: 'bo@example.com' });
    expect(JSON.stringify(links)).not.toContain(invite.token);
    await revokeLink(w.ctx(w.admin), { id: invite.id });
    expect(await listLinks(w.ctx(w.admin))).toHaveLength(0);
    await rejects(revokeLink(w.ctx(w.admin), { id: invite.id }), 'NOT_FOUND');
  });

  it('previews a link, and refuses to preview a bad one', async () => {
    const invite = await createInvite(w.ctx(w.admin), { email: 'bo@example.com' });
    expect(await previewLink(w.ctx(null), { token: invite.token, clientKey: 'c' })).toEqual({
      kind: 'invite',
      bandName: 'The Testers',
      email: 'bo@example.com',
      memberName: null,
      memberLoginId: null,
    });
    await rejects(
      previewLink(w.ctx(null), { token: 'nope-nope-nope-nope-nope', clientKey: 'c' }),
      'NOT_FOUND',
    );
  });

  it('throttles link redemption per client', async () => {
    for (let i = 0; i < 20; i++) {
      await previewLink(w.ctx(null), { token: 'nope-nope-nope-nope-nope', clientKey: 'z' }).catch(
        () => undefined,
      );
    }
    await rejects(
      previewLink(w.ctx(null), { token: 'nope-nope-nope-nope-nope', clientKey: 'z' }),
      'RATE_LIMITED',
    );
  }, 30000);

  it('does not let an invite token be used as a password reset, or the reverse', async () => {
    const member = await w.addMember('bo@example.com');
    const invite = await createInvite(w.ctx(w.admin), {});
    await rejects(
      redeemReset(w.ctx(null), { token: invite.token, password: PASSWORD, clientKey: 'c' }),
      'NOT_FOUND',
    );
    const reset = await createResetLink(w.ctx(w.admin), { userId: member.userId });
    await rejects(
      acceptInvite(w.ctx(null), {
        token: reset.token,
        name: 'X',
        loginId: 'xavier',
        email: 'x@example.com',
        password: PASSWORD,
        clientKey: 'c',
      }),
      'NOT_FOUND',
    );
  });
});

describe('password reset links (BR-02.6)', () => {
  it('sets a new password once, replaces older links and signs the member out everywhere', async () => {
    const member = await w.addMember('bo@example.com');
    const { db } = w;
    const { sql } = await import('drizzle-orm');
    await db.execute(
      sql`insert into session (id, "expiresAt", token, "userId") values ('s1', now() + interval '1 day', 'tok-1', ${member.userId})`,
    );
    const first = await createResetLink(w.ctx(w.admin), { userId: member.userId });
    const second = await createResetLink(w.ctx(w.admin), { userId: member.userId });
    await rejects(
      redeemReset(w.ctx(null), {
        token: first.token,
        password: 'a brand new pass',
        clientKey: 'c',
      }),
      'NOT_FOUND',
    );
    const preview = await previewLink(w.ctx(null), { token: second.token, clientKey: 'c' });
    expect(preview).toMatchObject({
      kind: 'password_reset',
      memberName: 'Member',
      // "bo@example.com" is too short a name to be a login ID, so the helper's fallback applies.
      memberLoginId: 'member',
    });

    await redeemReset(w.ctx(null), {
      token: second.token,
      password: 'a brand new pass',
      clientKey: 'c',
    });
    const sessions = await db.execute(sql`select count(*)::int as n from session`);
    expect((rowsOf(sessions)[0] as { n: number }).n).toBe(0);
    await rejects(
      redeemReset(w.ctx(null), {
        token: second.token,
        password: 'another new pass',
        clientKey: 'c',
      }),
      'NOT_FOUND',
    );
    // the new password works for changePassword's current-password check
    await expect(
      changePassword(w.ctx(member), {
        currentPassword: 'a brand new pass',
        newPassword: 'yet another pass',
      }),
    ).resolves.toBeUndefined();
  });

  it('only resets members of the admin’s own band who are active', async () => {
    await rejects(createResetLink(w.ctx(w.admin), { userId: 'not-a-member' }), 'NOT_FOUND');
    const member = await w.addMember('bo@example.com');
    const link = await createResetLink(w.ctx(w.admin), { userId: member.userId });
    await setActive(w.ctx(w.admin), { userId: member.userId, active: false });
    await rejects(
      redeemReset(w.ctx(null), { token: link.token, password: 'a brand new pass', clientKey: 'c' }),
      'NOT_FOUND',
    );
    await rejects(createResetLink(w.ctx(w.admin), { userId: member.userId }), 'NOT_FOUND');
    const links = await listLinks(w.ctx(w.admin));
    expect(links.find((l) => l.kind === 'password_reset')?.targetName).toBe('Member');
  });
});

describe('roles and deactivation (BR-02.4, BR-02.5, AC-02.4)', () => {
  it('promotes and demotes members', async () => {
    const member = await w.addMember('bo@example.com');
    await setRole(w.ctx(w.admin), { userId: member.userId, role: 'admin' });
    expect((await resolveActor(w.db, member.userId))?.role).toBe('admin');
    await setRole(w.ctx(w.admin), { userId: member.userId, role: 'admin' }); // no-op
    await setRole(w.ctx(w.admin), { userId: member.userId, role: 'member' });
    expect((await resolveActor(w.db, member.userId))?.role).toBe('member');
    await rejects(setRole(w.ctx(w.admin), { userId: 'ghost', role: 'admin' }), 'NOT_FOUND');
  });

  it('never leaves the band without an active admin', async () => {
    await rejects(
      setRole(w.ctx(w.admin), { userId: w.admin.userId, role: 'member' }),
      'CONFLICT',
      /at least one/,
    );
    await rejects(setActive(w.ctx(w.admin), { userId: w.admin.userId, active: false }), 'CONFLICT');
    const second = await w.addMember('bo@example.com');
    await setRole(w.ctx(w.admin), { userId: second.userId, role: 'admin' });
    await setRole(w.ctx(w.admin), { userId: w.admin.userId, role: 'member' });
    await rejects(
      setActive(w.ctx({ ...second, role: 'admin' }), { userId: second.userId, active: false }),
      'CONFLICT',
    );
  });

  it('deactivating ends sessions at once, keeps records, and reactivating restores access', async () => {
    const member = await w.addMember('bo@example.com');
    const { sql } = await import('drizzle-orm');
    await w.db.execute(
      sql`insert into session (id, "expiresAt", token, "userId") values ('s1', now() + interval '1 day', 'tok-1', ${member.userId})`,
    );
    await setActive(w.ctx(w.admin), { userId: member.userId, active: false });
    expect(await resolveActor(w.db, member.userId)).toBeNull();
    const sessions = await w.db.execute(sql`select count(*)::int as n from session`);
    expect((rowsOf(sessions)[0] as { n: number }).n).toBe(0);
    const row = await w.db.select().from(bandMembers).where(eq(bandMembers.userId, member.userId));
    expect(row).toHaveLength(1);
    await setActive(w.ctx(w.admin), { userId: member.userId, active: false }); // no-op
    await setActive(w.ctx(w.admin), { userId: member.userId, active: true });
    expect(await resolveActor(w.db, member.userId)).not.toBeNull();
  });

  it('refuses reactivation beyond the member limit', async () => {
    const member = await w.addMember('bo@example.com');
    await setActive(w.ctx(w.admin), { userId: member.userId, active: false });
    const { sql } = await import('drizzle-orm');
    await w.db.execute(sql`update bands set member_limit = 1 where id = ${w.band}`);
    await rejects(
      setActive(w.ctx(w.admin), { userId: member.userId, active: true }),
      'CONFLICT',
      /limited to 1/,
    );
  });

  it('keeps bands apart: an admin cannot touch another band’s member', async () => {
    const other = await w.addMember('bo@example.com');
    const foreign = { ...w.admin, bandId: '00000000-0000-0000-0000-000000000000' };
    await rejects(setRole(w.ctx(foreign), { userId: other.userId, role: 'admin' }), 'NOT_FOUND');
    await rejects(setActive(w.ctx(foreign), { userId: other.userId, active: false }), 'NOT_FOUND');
    expect(await listMembers(w.ctx({ ...foreign }))).toEqual([]);
  });
});

describe('members list and own profile', () => {
  it('lists members; only admins see login IDs and email addresses', async () => {
    const member = await w.addMember('bob@example.com', 'Bo');
    const asAdmin = await listMembers(w.ctx(w.admin));
    expect(asAdmin.map((m) => m.name)).toEqual(['Ada Admin', 'Bo']);
    expect(asAdmin.map((m) => m.loginId)).toEqual(['ada', 'bob']);
    expect(asAdmin.map((m) => m.email)).toEqual(['ada@example.com', 'bob@example.com']);
    const asMember = await listMembers(w.ctx(member));
    expect(asMember.every((m) => m.email === null && m.loginId === null)).toBe(true);
  });

  it('lets a member change name, picture, instruments and bio, and clear them again (BR-02.7)', async () => {
    const member = await w.addMember('bo@example.com', 'Bo');
    const mine = async () =>
      (await listMembers(w.ctx(w.admin))).find((m) => m.userId === member.userId);
    expect(await mine()).toMatchObject({ avatar: null, instruments: null, bio: null });

    await updateProfile(w.ctx(member), {
      name: 'Bo B.',
      avatar: 'drums',
      instruments: 'Drums, backing vocals',
      bio: 'Keeps time.',
    });
    expect(await mine()).toMatchObject({
      name: 'Bo B.',
      avatar: 'drums',
      instruments: 'Drums, backing vocals',
      bio: 'Keeps time.',
    });
    // Other members see the profile too; the admin's own row is untouched.
    const asMember = await listMembers(w.ctx(member));
    expect(asMember.find((m) => m.userId === member.userId)?.avatar).toBe('drums');
    expect(asMember.find((m) => m.userId === w.admin.userId)?.avatar).toBeNull();

    await updateProfile(w.ctx(member), { name: 'Bo B.' });
    expect(await mine()).toMatchObject({ avatar: null, instruments: null, bio: null });
    expect((await getOwnAccount(w.db, member.userId))?.name).toBe('Bo B.');
  });

  it('changes the password only with the correct current one and keeps the current session', async () => {
    const member = await w.addMember('bo@example.com');
    const { sql } = await import('drizzle-orm');
    await w.db.execute(
      sql`insert into session (id, "expiresAt", token, "userId") values ('s1', now() + interval '1 day', 'keep', ${member.userId}), ('s2', now() + interval '1 day', 'drop', ${member.userId})`,
    );
    await rejects(
      changePassword(w.ctx(member), {
        currentPassword: 'wrong wrong wrong',
        newPassword: 'new pass 12345',
      }),
      'VALIDATION',
    );
    await changePassword(w.ctx(member), {
      currentPassword: PASSWORD,
      newPassword: 'new pass 12345',
      keepSessionToken: 'keep',
    });
    const left = await w.db.execute(sql`select token from session`);
    expect(rowsOf(left)).toEqual([{ token: 'keep' }]);
  });
});

describe('login ID and optional email (BR-01.8, ADR-0020)', () => {
  const attempt = (identifier: string, clientKey = 'ip-1') =>
    checkSignIn(w.ctx(null), { identifier, clientKey });

  const joinWithoutEmail = async (loginId: string, name = 'No Mail') => {
    const invite = await createInvite(w.ctx(w.admin), {});
    return acceptInvite(w.ctx(null), {
      token: invite.token,
      name,
      loginId,
      password: PASSWORD,
      clientKey: `join-${loginId}`,
    });
  };

  it('accepts the login ID and the email of the same member, with one shared attempt counter', async () => {
    const byLoginId = await attempt('ada');
    const byEmail = await attempt('ada@example.com');
    expect(byLoginId).toEqual(byEmail);
    // 2 used above; 3 more reach the limit of 5, whichever identifier is typed.
    await attempt('ada');
    await attempt('ada@example.com');
    await attempt('ada');
    await rejects(attempt('ada@example.com'), 'RATE_LIMITED');
    await rejects(attempt('ada'), 'RATE_LIMITED');
  }, 20000);

  it('gives the generic error for an unknown login ID', async () => {
    await rejects(attempt('nobody'), 'UNAUTHENTICATED', /Invalid login ID, email or password/);
  });

  it('lets a member join and sign in without an email', async () => {
    const { userId, signInEmail } = await joinWithoutEmail('no.mail');
    expect(await resolveActor(w.db, userId)).toMatchObject({ role: 'member' });
    const account = await getOwnAccount(w.db, userId);
    expect(account).toMatchObject({ loginId: 'no.mail', email: null });
    const listed = (await listMembers(w.ctx(w.admin))).find((m) => m.userId === userId);
    expect(listed).toMatchObject({ loginId: 'no.mail', email: null });

    const ticket = await attempt('no.mail');
    expect(ticket.signInEmail).toBe(signInEmail);
    // The internal address is not a way in, and is never reported as an email.
    await rejects(attempt(signInEmail), 'UNAUTHENTICATED');
    expect(JSON.stringify(await listMembers(w.ctx(w.admin)))).not.toContain('no-email.invalid');
  });

  it('refuses a login ID that is already taken, without consuming the invite', async () => {
    const invite = await createInvite(w.ctx(w.admin), {});
    const input = { token: invite.token, name: 'Imp', password: PASSWORD, clientKey: 'c' };
    const error = await acceptInvite(w.ctx(null), { ...input, loginId: 'ada' }).catch(
      (e: DomainError) => e,
    );
    expect(error).toMatchObject({ code: 'CONFLICT' });
    expect((error as DomainError).fieldErrors?.loginId).toBeDefined();
    await expect(acceptInvite(w.ctx(null), { ...input, loginId: 'imp' })).resolves.toBeDefined();
  });

  it('still requires the invited email when the invitation names one', async () => {
    const invite = await createInvite(w.ctx(w.admin), { email: 'bo@example.com' });
    await rejects(
      acceptInvite(w.ctx(null), {
        token: invite.token,
        name: 'Bo',
        loginId: 'bo.b',
        password: PASSWORD,
        clientKey: 'c',
      }),
      'VALIDATION',
    );
  });

  it('lets a member change their login ID and add, change or remove their email', async () => {
    const member = await w.addMember('bob@example.com', 'Bo');
    const account = () => getOwnAccount(w.db, member.userId);

    await updateSignInDetails(w.ctx(member), { loginId: 'bo.drums', email: 'bob@example.com' });
    expect(await account()).toMatchObject({ loginId: 'bo.drums', email: 'bob@example.com' });
    await expect(attempt('bo.drums', 'a')).resolves.toBeDefined();
    await rejects(attempt('bob', 'b'), 'UNAUTHENTICATED');

    await updateSignInDetails(w.ctx(member), { loginId: 'bo.drums' });
    expect(await account()).toMatchObject({ loginId: 'bo.drums', email: null });
    await rejects(attempt('bob@example.com', 'c'), 'UNAUTHENTICATED');
    await expect(attempt('bo.drums', 'd')).resolves.toBeDefined();

    await updateSignInDetails(w.ctx(member), { loginId: 'bo.drums', email: 'new@example.com' });
    await expect(attempt('new@example.com', 'e')).resolves.toBeDefined();
  });

  it('refuses a login ID or email that belongs to someone else, but accepts the member’s own', async () => {
    const member = await w.addMember('bob@example.com', 'Bo');
    const taken = async (input: { loginId: string; email?: string }, field: string) => {
      const error = await updateSignInDetails(w.ctx(member), input).catch((e: DomainError) => e);
      expect(error).toMatchObject({ code: 'CONFLICT' });
      expect((error as DomainError).fieldErrors?.[field]).toBeDefined();
    };
    await taken({ loginId: 'ada', email: 'bob@example.com' }, 'loginId');
    await taken({ loginId: 'bob', email: 'ada@example.com' }, 'email');
    await expect(
      updateSignInDetails(w.ctx(member), { loginId: 'bob', email: 'bob@example.com' }),
    ).resolves.toBeUndefined();
    await rejects(updateSignInDetails(w.ctx(null), { loginId: 'someone' }), 'UNAUTHENTICATED');
  });
});

describe('hardening found in review', () => {
  it('caps sign-in attempts per account across client addresses (BR-01.5)', async () => {
    // Each attempt from a new address, as a client that forges its address would look.
    for (let i = 0; i < SIGN_IN_ACCOUNT_RULE.max; i += 1) {
      await checkSignIn(w.ctx(null), { identifier: 'ada', clientKey: `forged-${i}` });
    }
    await rejects(
      checkSignIn(w.ctx(null), { identifier: 'ada', clientKey: 'forged-next' }),
      'RATE_LIMITED',
    );
    // Other accounts, and unknown names, are not affected.
    await w.addMember('bob@example.com', 'Bo');
    await expect(
      checkSignIn(w.ctx(null), { identifier: 'bob', clientKey: 'forged-next' }),
    ).resolves.toBeDefined();
    w.clock.advance(SIGN_IN_ACCOUNT_RULE.windowMs + 1000);
    await expect(
      checkSignIn(w.ctx(null), { identifier: 'ada', clientKey: 'forged-next' }),
    ).resolves.toBeDefined();
  }, 30000);

  it('revokes the invitations a member created when that member is deactivated (BR-02.4)', async () => {
    const second = await w.addMember('bob@example.com', 'Bo');
    await setRole(w.ctx(w.admin), { userId: second.userId, role: 'admin' });
    const theirs = await createInvite(w.ctx({ ...second, role: 'admin' }), {});
    const mine = await createInvite(w.ctx(w.admin), {});

    await setActive(w.ctx(w.admin), { userId: second.userId, active: false });

    const input = { name: 'Back Again', password: PASSWORD, clientKey: 'c' };
    await rejects(
      acceptInvite(w.ctx(null), { ...input, token: theirs.token, loginId: 'back.again' }),
      'NOT_FOUND',
      /invalid, expired/,
    );
    // Invitations by other admins are untouched.
    await expect(
      acceptInvite(w.ctx(null), { ...input, token: mine.token, loginId: 'newcomer' }),
    ).resolves.toBeDefined();
  });

  it('locks setup on a hosted deployment until a setup code is configured (BR-01.1)', async () => {
    const { createTestDb } = await import('@/test/pglite');
    const fresh = await createTestDb();
    try {
      const ctx = { db: fresh.db, clock: w.clock, actor: null };
      const input = {
        bandName: 'B',
        timeZone: 'UTC',
        name: 'N',
        loginId: 'nina',
        password: PASSWORD,
      };
      await rejects(
        setupBand(ctx, input, { setupToken: undefined, tokenRequired: true }),
        'FORBIDDEN',
        /Setup is locked/,
      );
      expect(await isSetupOpen(fresh.db)).toBe(true);
      await rejects(
        setupBand(ctx, input, { setupToken: 's3cret', tokenRequired: true }),
        'FORBIDDEN',
        /setup code is not correct/,
      );
      await setupBand(
        ctx,
        { ...input, setupToken: 's3cret' },
        { setupToken: 's3cret', tokenRequired: true },
      );
      expect(await isSetupOpen(fresh.db)).toBe(false);
    } finally {
      await fresh.close();
    }
  });
});
