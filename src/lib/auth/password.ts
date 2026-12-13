// Password hashing is delegated to Better Auth (scrypt, per-hash salt) so that hashes we write
// during setup, invitations and resets are accepted by its sign-in (ADR-0004).
export { hashPassword, verifyPassword } from 'better-auth/crypto';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;
