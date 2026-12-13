import { afterEach, describe, expect, it, vi } from 'vitest';
import { EnvError, authSecret, getEnv, isHostedDeployment, parseEnv, resetEnvCache } from './env';

const SECRET = 'x'.repeat(32);

describe('parseEnv', () => {
  it('applies safe defaults for a bare development environment', () => {
    const env = parseEnv({});
    expect(env.NODE_ENV).toBe('development');
    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.APP_URL).toBe('http://localhost:3000');
    expect(env.MUSIC_SEARCH_PROVIDER).toBe('musicbrainz');
  });

  it('treats empty strings as unset so a copied .env.example works', () => {
    const env = parseEnv({
      DATABASE_URL: '',
      SETUP_TOKEN: '  ',
      APP_URL: '',
      MUSIC_SEARCH_PROVIDER: '',
      MUSICBRAINZ_CONTACT: '',
    });
    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.SETUP_TOKEN).toBeUndefined();
    expect(env.APP_URL).toBe('http://localhost:3000');
    expect(env.MUSIC_SEARCH_PROVIDER).toBe('musicbrainz');
    expect(env.MUSICBRAINZ_CONTACT).toBeUndefined();
  });

  it('accepts the documented provider switch', () => {
    expect(parseEnv({ MUSIC_SEARCH_PROVIDER: 'none' }).MUSIC_SEARCH_PROVIDER).toBe('none');
  });

  it('rejects an unknown provider and a malformed URL with a readable message', () => {
    expect(() => parseEnv({ MUSIC_SEARCH_PROVIDER: 'spotify' })).toThrow(EnvError);
    expect(() => parseEnv({ APP_URL: 'not a url' })).toThrow(/APP_URL/);
  });

  it('requires DATABASE_URL in production (PGlite is development only)', () => {
    expect(() => parseEnv({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL is required/);
    expect(
      parseEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgres://u:p@host/db',
        APP_URL: 'https://band.example',
        BETTER_AUTH_SECRET: SECRET,
      }).DATABASE_URL,
    ).toBe('postgres://u:p@host/db');
  });

  it('allows the embedded database in production mode only with an explicit opt-in', () => {
    expect(parseEnv({}).ALLOW_EMBEDDED_DB).toBe('false');
    expect(() => parseEnv({ NODE_ENV: 'production', ALLOW_EMBEDDED_DB: 'false' })).toThrow(
      /DATABASE_URL is required/,
    );
    expect(
      parseEnv({ NODE_ENV: 'production', ALLOW_EMBEDDED_DB: 'true', BETTER_AUTH_SECRET: SECRET })
        .DATABASE_URL,
    ).toBe(undefined);
    expect(() => parseEnv({ ALLOW_EMBEDDED_DB: 'yes' })).toThrow(/ALLOW_EMBEDDED_DB/);
  });
});

describe('BETTER_AUTH_SECRET', () => {
  const prod = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgres://u:p@host/db',
    APP_URL: 'https://band.example',
  };

  it('is required in production and must be long enough', () => {
    expect(() => parseEnv(prod)).toThrow(/BETTER_AUTH_SECRET is required/);
    expect(() => parseEnv({ ...prod, BETTER_AUTH_SECRET: 'short' })).toThrow(/at least 32/);
    expect(parseEnv({ ...prod, BETTER_AUTH_SECRET: SECRET }).BETTER_AUTH_SECRET).toBe(SECRET);
  });

  it('falls back to a fixed development secret only outside production', () => {
    expect(authSecret(parseEnv({}))).toMatch(/^dev-only/);
    expect(authSecret(parseEnv({ BETTER_AUTH_SECRET: SECRET }))).toBe(SECRET);
  });
});

describe('getEnv', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  it('parses process.env once and caches the result', () => {
    vi.stubEnv('SETUP_TOKEN', 'abc');
    resetEnvCache();
    const first = getEnv();
    vi.stubEnv('SETUP_TOKEN', 'changed');
    expect(getEnv()).toBe(first);
    expect(first.SETUP_TOKEN).toBe('abc');
  });

  it('accepts an optional MusicBrainz mirror URL and rejects a malformed one', () => {
    expect(parseEnv({ MUSICBRAINZ_BASE_URL: '' }).MUSICBRAINZ_BASE_URL).toBeUndefined();
    expect(parseEnv({ MUSICBRAINZ_BASE_URL: 'http://localhost:3199' }).MUSICBRAINZ_BASE_URL).toBe(
      'http://localhost:3199',
    );
    expect(() => parseEnv({ MUSICBRAINZ_BASE_URL: 'nope' })).toThrow(/MUSICBRAINZ_BASE_URL/);
  });
});

describe('APP_URL on a hosted deployment (NFR-06)', () => {
  const hosted = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgres://u:p@host/db',
    BETTER_AUTH_SECRET: SECRET,
  };

  it('must be given: the localhost default would break sign-in links and secure cookies', () => {
    expect(() => parseEnv(hosted)).toThrow(/APP_URL is required in production/);
    expect(() => parseEnv({ ...hosted, APP_URL: '  ' })).toThrow(/APP_URL is required/);
    expect(parseEnv({ ...hosted, APP_URL: 'https://band.example' }).APP_URL).toBe(
      'https://band.example',
    );
  });

  it('keeps its default for development and for a local production run', () => {
    expect(parseEnv({}).APP_URL).toBe('http://localhost:3000');
    const local = parseEnv({
      NODE_ENV: 'production',
      ALLOW_EMBEDDED_DB: 'true',
      BETTER_AUTH_SECRET: SECRET,
    });
    expect(local.APP_URL).toBe('http://localhost:3000');
    expect(isHostedDeployment(local)).toBe(false);
    expect(isHostedDeployment(parseEnv({}))).toBe(false);
    expect(isHostedDeployment(parseEnv({ ...hosted, APP_URL: 'https://band.example' }))).toBe(true);
  });
});
