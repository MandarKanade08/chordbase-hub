import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, rowsOf, type TestDb } from '../../test/pglite';
import { fixedClock } from '../clock';
import {
  checkCredentialPassword,
  countUsers,
  createCredentialUser,
  createRestoredUser,
  findSignInTarget,
  findUserByEmail,
  findUserByLoginId,
  getUserSummaries,
  identityConflict,
  renameUser,
  revokeSessions,
  setCredentialPassword,
  updateSignInIdentity,
} from './accounts';
import { createAuth, type Auth } from './create-auth';

// Better Auth and our own account writer must agree on the storage format: that is what lets
// setup, invitations and resets create users without Better Auth's (disabled) sign-up endpoint.

let t: TestDb;
let auth: Auth;
const clock = fixedClock('2026-01-15T10:00:00Z');
const PASSWORD = 'correct horse battery';

beforeAll(async () => {
  t = await createTestDb();
  auth = createAuth(t.db, {
    secret: 'test-secret-test-secret-test-secret-1234',
    baseURL: 'http://localhost:3000',
    secureCookies: false,
  });
});
afterAll(async () => {
  await t.close();
});

const signIn = (email: string, password: string) =>
  auth.api.signInEmail({ body: { email, password }, returnHeaders: true });

describe('credential users written by accounts.ts', () => {
  let userId: string;

  it('can sign in through Better Auth and get a session', async () => {
    ({ id: userId } = await createCredentialUser(t.db, clock, {
      name: 'Ada',
      loginId: 'ada',
      email: 'ada@example.com',
      password: PASSWORD,
    }));
    const { headers, response } = await signIn('ada@example.com', PASSWORD);
    expect(response.user.id).toBe(userId);
    const cookie = headers.get('set-cookie');
    expect(cookie).toContain('session_token');
    expect(cookie?.toLowerCase()).toContain('httponly');
    expect(cookie?.toLowerCase()).toContain('samesite=lax');

    const cookieHeader = (cookie ?? '').split(';')[0] ?? '';
    const session = await auth.api.getSession({ headers: new Headers({ cookie: cookieHeader }) });
    expect(session?.user.email).toBe('ada@example.com');
  });

  it('rejects a wrong password and an unknown email', async () => {
    await expect(signIn('ada@example.com', 'not the password')).rejects.toBeDefined();
    await expect(signIn('ghost@example.com', PASSWORD)).rejects.toBeDefined();
  });

  it('keeps Better Auth sign-up disabled', async () => {
    await expect(
      auth.api.signUpEmail({
        body: { email: 'new@example.com', password: PASSWORD, name: 'New' },
      }),
    ).rejects.toBeDefined();
    expect(await findUserByEmail(t.db, 'new@example.com')).toBeUndefined();
  });

  it('stores a hash, never the password', async () => {
    const result = await t.db.execute(`select password from account where "userId" = '${userId}'`);
    const stored = (rowsOf(result)[0] as { password: string }).password;
    expect(stored).not.toContain(PASSWORD);
    expect(stored.length).toBeGreaterThan(40);
  });

  it('uses the new password after setCredentialPassword', async () => {
    await setCredentialPassword(t.db, clock, userId, 'a completely new one');
    expect(await checkCredentialPassword(t.db, userId, PASSWORD)).toBe(false);
    expect(await checkCredentialPassword(t.db, userId, 'a completely new one')).toBe(true);
    await expect(signIn('ada@example.com', 'a completely new one')).resolves.toBeDefined();
    await expect(signIn('ada@example.com', PASSWORD)).rejects.toBeDefined();
  });

  it('ends sessions on revokeSessions, optionally keeping one', async () => {
    const { headers } = await signIn('ada@example.com', 'a completely new one');
    const cookie = (headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    const live = () => auth.api.getSession({ headers: new Headers({ cookie }) });
    expect(await live()).not.toBeNull();
    await revokeSessions(t.db, userId, 'some-other-token');
    expect(await live()).toBeNull();
  });
});

describe('accounts helpers', () => {
  it('refuses a duplicate email or login ID and reports unknown accounts', async () => {
    await expect(
      createCredentialUser(t.db, clock, {
        name: 'Dup',
        loginId: 'dup',
        email: 'ada@example.com',
        password: PASSWORD,
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(
      createCredentialUser(t.db, clock, {
        name: 'Dup',
        loginId: 'ada',
        email: 'dup@example.com',
        password: PASSWORD,
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(setCredentialPassword(t.db, clock, 'nobody', PASSWORD)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(await checkCredentialPassword(t.db, 'nobody', PASSWORD)).toBe(false);
  });

  it('counts, finds, summarises and renames users', async () => {
    expect(await countUsers(t.db)).toBe(1);
    const found = await findUserByEmail(t.db, 'ada@example.com');
    expect(found?.name).toBe('Ada');
    expect(await getUserSummaries(t.db, [])).toEqual(new Map());
    await renameUser(t.db, clock, found!.id, 'Ada L.');
    const map = await getUserSummaries(t.db, [found!.id]);
    expect(map.get(found!.id)?.name).toBe('Ada L.');
  });
});

describe('login IDs and members without an email (ADR-0020)', () => {
  it('lets a user without an email sign in through Better Auth, and hides the placeholder', async () => {
    const created = await createCredentialUser(t.db, clock, {
      name: 'No Mail',
      loginId: 'no.mail',
      password: PASSWORD,
    });
    expect(created.signInEmail).toBe(`${created.id}@no-email.invalid`);

    // What the sign-in action does: resolve the login ID, then hand the library its address.
    const target = await findSignInTarget(t.db, 'no.mail');
    expect(target).toEqual(created);
    const { response } = await signIn(target!.signInEmail, PASSWORD);
    expect(response.user.id).toBe(created.id);

    const summary = (await getUserSummaries(t.db, [created.id])).get(created.id);
    expect(summary).toEqual({ id: created.id, name: 'No Mail', loginId: 'no.mail', email: null });
    expect(await findUserByLoginId(t.db, 'no.mail')).toEqual(summary);
    // The placeholder is not an email anyone can be found or signed in by.
    expect(await findUserByEmail(t.db, created.signInEmail)).toBeUndefined();
    expect(await findSignInTarget(t.db, created.signInEmail)).toBeUndefined();
  });

  it('resolves an identifier by its "@": email or login ID', async () => {
    const ada = await findUserByEmail(t.db, 'ada@example.com');
    expect((await findSignInTarget(t.db, 'ada'))?.id).toBe(ada!.id);
    expect((await findSignInTarget(t.db, 'ada@example.com'))?.id).toBe(ada!.id);
    expect(await findSignInTarget(t.db, 'nobody')).toBeUndefined();
    expect(await findSignInTarget(t.db, 'nobody@example.com')).toBeUndefined();
  });

  it('changes login ID and email, keeps the session, and signs in with the new email', async () => {
    const user = await findUserByLoginId(t.db, 'no.mail');
    const before = await findSignInTarget(t.db, 'no.mail');
    const { headers } = await signIn(before!.signInEmail, PASSWORD);
    const cookie = (headers.get('set-cookie') ?? '').split(';')[0] ?? '';

    await updateSignInIdentity(t.db, clock, user!.id, {
      loginId: 'with.mail',
      email: 'with.mail@example.com',
    });
    expect(await findSignInTarget(t.db, 'no.mail')).toBeUndefined();
    expect((await findSignInTarget(t.db, 'with.mail'))?.signInEmail).toBe('with.mail@example.com');
    await expect(signIn('with.mail@example.com', PASSWORD)).resolves.toBeDefined();
    expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).not.toBeNull();

    // Removing the email puts the placeholder back.
    await updateSignInIdentity(t.db, clock, user!.id, { loginId: 'with.mail', email: null });
    expect((await findUserByLoginId(t.db, 'with.mail'))?.email).toBeNull();
    await expect(signIn('with.mail@example.com', PASSWORD)).rejects.toBeDefined();
  });

  it('refuses values that belong to another user and reports an unknown account', async () => {
    const user = await findUserByLoginId(t.db, 'with.mail');
    await expect(
      updateSignInIdentity(t.db, clock, user!.id, { loginId: 'ada', email: null }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(
      updateSignInIdentity(t.db, clock, user!.id, {
        loginId: 'with.mail',
        email: 'ada@example.com',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(
      updateSignInIdentity(t.db, clock, 'nobody', { loginId: 'free.id', email: null }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('enforces the login ID format and uniqueness in the database too', async () => {
    const insert = (id: string, username: string) =>
      t.db.execute(
        `insert into "user" (id, name, username, email) values ('${id}', 'X', '${username}', '${id}@example.com')`,
      );
    await expect(insert('u-bad-1', 'Has Space')).rejects.toBeDefined();
    await expect(insert('u-bad-2', 'a@b')).rejects.toBeDefined();
    await expect(insert('u-bad-3', 'ab')).rejects.toBeDefined();
    await expect(insert('u-bad-4', 'ada')).rejects.toBeDefined();
  });
});

describe('a member restored from a backup (BR-12.3)', () => {
  it('has no password until one is set, and can then sign in', async () => {
    await createRestoredUser(t.db, {
      id: 'restored-1',
      name: 'Restored',
      loginId: 'restored.one',
      email: 'restored@example.com',
      createdAt: new Date('2026-01-01T00:00:00Z'),
    });
    expect(await checkCredentialPassword(t.db, 'restored-1', PASSWORD)).toBe(false);
    await expect(signIn('restored@example.com', PASSWORD)).rejects.toBeDefined();

    // What redeeming an admin-issued reset link does.
    await setCredentialPassword(t.db, clock, 'restored-1', 'first password ever');
    expect(await checkCredentialPassword(t.db, 'restored-1', 'first password ever')).toBe(true);
    const { response } = await signIn('restored@example.com', 'first password ever');
    expect(response.user.id).toBe('restored-1');

    // A second reset replaces it; there is still exactly one credential.
    await setCredentialPassword(t.db, clock, 'restored-1', 'second password');
    expect(await checkCredentialPassword(t.db, 'restored-1', 'first password ever')).toBe(false);
    const rows = rowsOf(
      await t.db.execute(`select count(*)::int as n from account where "userId" = 'restored-1'`),
    );
    expect(rows[0]).toEqual({ n: 1 });
  });
});

describe('two people choosing the same login ID or email at once (AC-01.8)', () => {
  it('turns the database refusal into the usual field error', () => {
    const byLoginId = identityConflict({
      message: 'Failed query',
      cause: { code: '23505', constraint: 'user_username_unique' },
    });
    expect(byLoginId).toMatchObject({
      code: 'CONFLICT',
      fieldErrors: { loginId: [expect.any(String)] },
    });
    const byEmail = identityConflict({ code: '23505', constraint: 'user_email_unique' });
    expect(byEmail).toMatchObject({
      code: 'CONFLICT',
      fieldErrors: { email: [expect.any(String)] },
    });
  });

  it('leaves every other error as it is', () => {
    const other = new Error('connection lost');
    expect(identityConflict(other)).toBe(other);
    const check = { code: '23514', constraint: 'user_username_format' };
    expect(identityConflict(check)).toBe(check);
    expect(identityConflict(undefined)).toBeUndefined();
  });

  it('is what a real duplicate insert produces', async () => {
    // No check first: straight to the constraint, as the loser of a race would.
    const error = await createRestoredUser(t.db, {
      id: 'race-loser',
      name: 'Loser',
      loginId: 'ada',
      email: null,
      createdAt: new Date(),
    }).catch((e: unknown) => e);
    expect(identityConflict(error)).toMatchObject({
      code: 'CONFLICT',
      fieldErrors: { loginId: [expect.any(String)] },
    });
  });
});
