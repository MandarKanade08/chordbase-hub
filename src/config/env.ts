import { z } from 'zod';

/**
 * Server-side environment, validated once. Never import this from client components:
 * none of these values may reach the browser (NFR-09).
 *
 * Empty strings count as "unset" so a copied `.env.example` works as-is.
 */
const emptyToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optionalString = z.preprocess(emptyToUndefined, z.string().optional());

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** Unset = embedded PGlite database (dev/test only). */
  DATABASE_URL: optionalString,
  /**
   * Opt-in to the embedded PGlite database in production mode (`next start`), for local
   * end-to-end runs only (ADR-0011). Never set this on a real deployment.
   */
  ALLOW_EMBEDDED_DB: z.preprocess(emptyToUndefined, z.enum(['true', 'false']).default('false')),
  BETTER_AUTH_SECRET: optionalString,
  APP_URL: z.preprocess(emptyToUndefined, z.string().url().default('http://localhost:3000')),
  SETUP_TOKEN: optionalString,
  MUSIC_SEARCH_PROVIDER: z.preprocess(
    emptyToUndefined,
    z.enum(['musicbrainz', 'none']).default('musicbrainz'),
  ),
  MUSICBRAINZ_CONTACT: optionalString,
  /** Only for a MusicBrainz mirror or a local stand-in during tests; leave unset to use musicbrainz.org. */
  MUSICBRAINZ_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
});

export const MIN_SECRET_LENGTH = 32;

export type Env = z.infer<typeof schema>;

export class EnvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EnvError';
  }
}

export function parseEnv(source: Record<string, string | undefined>): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new EnvError(`Invalid environment: ${issues}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production' && !env.DATABASE_URL && env.ALLOW_EMBEDDED_DB !== 'true') {
    throw new EnvError(
      'DATABASE_URL is required in production (the embedded PGlite database is for local development and tests; ' +
        'set ALLOW_EMBEDDED_DB=true only for local end-to-end runs).',
    );
  }
  // A real deployment must say where it lives: the default would hand out sign-in links to
  // http://localhost and switch secure cookies off (NFR-06).
  if (isHostedDeployment(env) && emptyToUndefined(source.APP_URL) === undefined) {
    throw new EnvError(
      'APP_URL is required in production: the public address of the app, for example https://your-band.vercel.app',
    );
  }
  if (env.NODE_ENV === 'production' && (env.BETTER_AUTH_SECRET?.length ?? 0) < MIN_SECRET_LENGTH) {
    throw new EnvError(
      `BETTER_AUTH_SECRET is required in production and must be at least ${MIN_SECRET_LENGTH} characters. ` +
        'Generate one with: openssl rand -base64 32',
    );
  }
  return env;
}

/**
 * A deployment other people can reach: production mode on a real database. A local production
 * run for testing (`ALLOW_EMBEDDED_DB=true`) is not one.
 */
export function isHostedDeployment(env: Pick<Env, 'NODE_ENV' | 'ALLOW_EMBEDDED_DB'>): boolean {
  return env.NODE_ENV === 'production' && env.ALLOW_EMBEDDED_DB !== 'true';
}

/** Fixed secret for local development and tests only; production refuses to start without a real one. */
const DEV_SECRET = 'dev-only-secret-not-for-production-use-0123456789';

export function authSecret(env: Env): string {
  return env.BETTER_AUTH_SECRET ?? DEV_SECRET;
}

let cached: Env | undefined;

/** Lazily parsed process environment. */
export function getEnv(): Env {
  cached ??= parseEnv(process.env as Record<string, string | undefined>);
  return cached;
}

/** Test helper: forget the cached environment. */
export function resetEnvCache(): void {
  cached = undefined;
}
