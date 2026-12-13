import { nextCookies } from 'better-auth/next-js';
import { authSecret, getEnv } from '../../config/env';
import { getDb } from '../db';
import { createAuth, type Auth } from './create-auth';

const globalForAuth = globalThis as unknown as { __chordbaseAuth?: Promise<Auth> };

/**
 * Process-wide Better Auth instance wired to the app database and environment.
 * `nextCookies` lets Server Actions set the session cookie.
 */
export function getAuth(): Promise<Auth> {
  globalForAuth.__chordbaseAuth ??= (async () => {
    const env = getEnv();
    return createAuth(await getDb(), {
      secret: authSecret(env),
      baseURL: env.APP_URL,
      secureCookies: env.APP_URL.startsWith('https://'),
      plugins: [nextCookies()],
    });
  })();
  return globalForAuth.__chordbaseAuth;
}
