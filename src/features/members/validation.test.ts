import { describe, expect, it } from 'vitest';
import {
  acceptInviteInputSchema,
  emailSchema,
  loginIdSchema,
  optionalEmailSchema,
  setupInputSchema,
  signInInputSchema,
  updateProfileInputSchema,
  updateSignInDetailsInputSchema,
} from './validation';

const fieldsWithIssues = (result: {
  success: boolean;
  error?: { issues: { path: PropertyKey[] }[] };
}) =>
  // One entry per field, however many rules it broke.
  result.success ? [] : [...new Set((result.error?.issues ?? []).map((i) => String(i.path[0])))];

describe('login ID (BR-01.8)', () => {
  it('folds case and trims, so capital letters never matter', () => {
    expect(loginIdSchema.parse('  John.Doe ')).toBe('john.doe');
  });

  it.each(['ab', 'x'.repeat(31), 'john doe', 'john@doe', '.john', 'john.', 'jöhn', ''])(
    'refuses %j',
    (value) => {
      expect(loginIdSchema.safeParse(value).success).toBe(false);
    },
  );

  it.each(['abc', 'john.doe', 'maya_rao-2', 'x'.repeat(30)])('accepts %s', (value) => {
    expect(loginIdSchema.parse(value)).toBe(value);
  });
});

describe('email is optional (BR-01.8)', () => {
  it('treats a blank field as "none" and normalises a given address', () => {
    expect(optionalEmailSchema.parse('')).toBeUndefined();
    expect(optionalEmailSchema.parse('   ')).toBeUndefined();
    expect(optionalEmailSchema.parse(undefined)).toBeUndefined();
    expect(optionalEmailSchema.parse(' Ada@Example.COM ')).toBe('ada@example.com');
  });

  it('still refuses something that is not an address', () => {
    expect(optionalEmailSchema.safeParse('not-an-email').success).toBe(false);
  });

  it('never accepts the internal "no email" address as someone’s email', () => {
    expect(emailSchema.safeParse('whoever@no-email.invalid').success).toBe(false);
    expect(emailSchema.safeParse('WHOEVER@No-Email.Invalid').success).toBe(false);
  });
});

describe('forms', () => {
  const base = { name: 'Ada', loginId: 'Ada.L', password: 'correct horse battery' };

  it('setup and join need a login ID but no email', () => {
    const setup = setupInputSchema.parse({ ...base, bandName: 'Band', timeZone: 'UTC', email: '' });
    expect(setup.loginId).toBe('ada.l');
    expect(setup.email).toBeUndefined();
    const join = acceptInviteInputSchema.parse({ ...base, token: 't'.repeat(30) });
    expect(join.loginId).toBe('ada.l');
    expect(join.email).toBeUndefined();

    expect(
      fieldsWithIssues(
        setupInputSchema.safeParse({ ...base, loginId: '', bandName: 'Band', timeZone: 'UTC' }),
      ),
    ).toEqual(['loginId']);
    expect(
      fieldsWithIssues(
        acceptInviteInputSchema.safeParse({ ...base, loginId: 'a b', token: 't'.repeat(30) }),
      ),
    ).toEqual(['loginId']);
  });

  it('sign-in takes one identifier: a login ID or an email, in any letter case', () => {
    expect(signInInputSchema.parse({ identifier: ' John.Doe ', password: 'x' }).identifier).toBe(
      'john.doe',
    );
    expect(
      signInInputSchema.parse({ identifier: 'Ada@Example.com', password: 'x' }).identifier,
    ).toBe('ada@example.com');
    expect(
      fieldsWithIssues(signInInputSchema.safeParse({ identifier: ' ', password: 'x' })),
    ).toEqual(['identifier']);
  });

  it('sign-in details: login ID required, blank email removes it', () => {
    expect(updateSignInDetailsInputSchema.parse({ loginId: 'Bo.B', email: '' })).toEqual({
      loginId: 'bo.b',
      email: undefined,
    });
    expect(
      fieldsWithIssues(
        updateSignInDetailsInputSchema.safeParse({ loginId: 'bo', email: 'x' }),
      ).sort(),
    ).toEqual(['email', 'loginId']);
  });
});

describe('profile (BR-02.7)', () => {
  it('accepts a built-in picture, instruments and a bio; blanks clear them', () => {
    expect(
      updateProfileInputSchema.parse({
        name: ' Bo ',
        avatar: 'drums',
        instruments: ' Drums ',
        bio: 'Keeps time.',
      }),
    ).toEqual({ name: 'Bo', avatar: 'drums', instruments: 'Drums', bio: 'Keeps time.' });
    expect(
      updateProfileInputSchema.parse({ name: 'Bo', avatar: '', instruments: '', bio: '  ' }),
    ).toEqual({ name: 'Bo', avatar: undefined, instruments: undefined, bio: undefined });
  });

  it('refuses an unknown picture and over-long text', () => {
    const issues = (input: object) =>
      fieldsWithIssues(updateProfileInputSchema.safeParse({ name: 'Bo', ...input }));
    expect(issues({ avatar: 'https://evil.example/me.png' })).toEqual(['avatar']);
    expect(issues({ avatar: 'nope' })).toEqual(['avatar']);
    expect(issues({ instruments: 'x'.repeat(81) })).toEqual(['instruments']);
    expect(issues({ bio: 'x'.repeat(501) })).toEqual(['bio']);
    expect(issues({ name: '' })).toEqual(['name']);
  });
});
