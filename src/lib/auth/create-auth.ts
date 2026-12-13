import { betterAuth } from 'better-auth';
import type { BetterAuthPlugin } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APP } from '../../config/app';
import type { Db } from '../db/types';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './password';
import * as authSchema from './schema';

export const SESSION_DAYS = 30;

export interface AuthSettings {
  secret: string;
  baseURL: string;
  /** Secure cookies. Required for https; off only for http://localhost. */
  secureCookies: boolean;
  plugins?: BetterAuthPlugin[];
}

/**
 * Builds the Better Auth instance (ADR-0004). Deliberately minimal:
 * - email + password only, no social providers, no email sending. Members sign in with a login
 *   ID or an email; our sign-in action resolves either to the account first (ADR-0020);
 * - **sign-up is disabled** in the library: accounts are created only by our own setup and invite
 *   services, which write the same tables inside a transaction;
 * - sessions live in our database and are checked on every request (no cookie cache), so
 *   deactivating a member takes effect immediately;
 * - telemetry is off.
 * The HTTP handler is intentionally not mounted: sign-in and sign-out are Server Actions.
 */
export function createAuth(db: Db, settings: AuthSettings) {
  return betterAuth({
    appName: APP.name,
    baseURL: settings.baseURL,
    secret: settings.secret,
    database: drizzleAdapter(db, { provider: 'pg', schema: authSchema }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
    },
    user: {
      additionalFields: {
        // The login ID (ADR-0020). Declared here because the library checks the shape of its own
        // tables and refuses a mandatory column it does not know. It never sets the value:
        // sign-up is disabled and accounts.ts creates every user.
        username: { type: 'string', required: true, input: false },
      },
    },
    session: {
      expiresIn: SESSION_DAYS * 24 * 60 * 60,
      updateAge: 24 * 60 * 60, // sliding window: refreshed at most once a day
    },
    advanced: { useSecureCookies: settings.secureCookies },
    telemetry: { enabled: false },
    plugins: settings.plugins ?? [],
  });
}

export type Auth = ReturnType<typeof createAuth>;
