import { describe, expect, it } from 'vitest';
import { authorize, requireActor, type Actor } from './authz';
import { DomainError } from './result';

const member: Actor = { userId: 'u1', bandId: 'b1', role: 'member' };
const admin: Actor = { userId: 'u2', bandId: 'b1', role: 'admin' };

describe('authorize', () => {
  it('lets anyone through public operations and returns the actor if any', () => {
    expect(authorize(null, 'public')).toBeNull();
    expect(authorize(member, 'public')).toBe(member);
  });

  it('requires a signed-in active member for member operations', () => {
    expect(() => authorize(null, 'member')).toThrowError(
      expect.objectContaining({ code: 'UNAUTHENTICATED' }),
    );
    expect(authorize(member, 'member')).toBe(member);
    expect(authorize(admin, 'member')).toBe(admin);
  });

  it('requires an admin for admin operations', () => {
    expect(() => authorize(null, 'admin')).toThrow(DomainError);
    expect(() => authorize(member, 'admin')).toThrowError(
      expect.objectContaining({ code: 'FORBIDDEN' }),
    );
    expect(authorize(admin, 'admin')).toBe(admin);
  });
});

describe('requireActor', () => {
  it('returns the actor or throws', () => {
    expect(requireActor(admin, 'admin')).toBe(admin);
    expect(() => requireActor(null, 'member')).toThrow(DomainError);
  });
});
