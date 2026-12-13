import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearOperationsForTest, defineOperation, listOperations } from './operations';

describe('operation registry', () => {
  beforeEach(() => clearOperationsForTest());
  afterEach(() => vi.unstubAllEnvs());

  it('registers operations and lists them sorted by name', () => {
    defineOperation({ name: 'songs.create', role: 'member', fr: 'FR-03' });
    defineOperation({ name: 'members.invite', role: 'admin', fr: 'FR-02' });
    expect(listOperations().map((o) => o.name)).toEqual(['members.invite', 'songs.create']);
  });

  it('rejects duplicate names so two actions cannot share one authorisation entry', () => {
    defineOperation({ name: 'songs.create', role: 'member', fr: 'FR-03' });
    expect(() => defineOperation({ name: 'songs.create', role: 'admin', fr: 'FR-03' })).toThrow(
      /already registered/,
    );
  });

  it('rejects duplicates in production too', () => {
    vi.stubEnv('NODE_ENV', 'production');
    defineOperation({ name: 'songs.create', role: 'member', fr: 'FR-03' });
    expect(() => defineOperation({ name: 'songs.create', role: 'member', fr: 'FR-03' })).toThrow(
      /already registered/,
    );
  });

  it('accepts a repeat in development, where an edited module is run again, keeping the newer one', () => {
    vi.stubEnv('NODE_ENV', 'development');
    defineOperation({ name: 'songs.create', role: 'member', fr: 'FR-03' });
    expect(() =>
      defineOperation({ name: 'songs.create', role: 'admin', fr: 'FR-03' }),
    ).not.toThrow();
    expect(listOperations()).toEqual([{ name: 'songs.create', role: 'admin', fr: 'FR-03' }]);
  });
});
