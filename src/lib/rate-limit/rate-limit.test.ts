import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixedClock } from '../clock';
import { createTestDb, rowsOf, type TestDb } from '../../test/pglite';
import { consume, rateLimitKey, reset } from './index';

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.close();
});

const rule = { max: 3, windowMs: 60_000 };

describe('rateLimitKey', () => {
  it('is stable, scoped and does not expose its inputs', () => {
    const key = rateLimitKey('signin', 'ada@example.com', '203.0.113.7');
    expect(key).toBe(rateLimitKey('signin', 'ada@example.com', '203.0.113.7'));
    expect(key).not.toBe(rateLimitKey('signin', 'ada@example.com', '203.0.113.8'));
    expect(key.startsWith('signin:')).toBe(true);
    expect(key).not.toContain('ada');
    expect(key).not.toContain('203');
    // parts cannot be shifted across the separator
    expect(rateLimitKey('s', 'ab', 'c')).not.toBe(rateLimitKey('s', 'a', 'bc'));
  });
});

describe('consume', () => {
  it('allows up to max attempts per window, then blocks with a retry hint', async () => {
    const clock = fixedClock('2026-01-01T00:00:00Z');
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await consume(t.db, clock, 'k1', rule));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results.map((r) => r.count)).toEqual([1, 2, 3, 4]);
    expect(results[3]?.retryAfterSeconds).toBe(60);
    clock.advance(20_000);
    expect((await consume(t.db, clock, 'k1', rule)).retryAfterSeconds).toBe(40);
  });

  it('starts a new window once the old one has elapsed', async () => {
    const clock = fixedClock('2026-01-01T00:00:00Z');
    for (let i = 0; i < 4; i++) await consume(t.db, clock, 'k2', rule);
    clock.advance(60_001);
    const next = await consume(t.db, clock, 'k2', rule);
    expect(next).toMatchObject({ allowed: true, count: 1 });
  });

  it('keeps keys independent and reset forgets a key', async () => {
    const clock = fixedClock('2026-01-01T00:00:00Z');
    for (let i = 0; i < 4; i++) await consume(t.db, clock, 'k3', rule);
    expect((await consume(t.db, clock, 'k4', rule)).allowed).toBe(true);
    await reset(t.db, 'k3');
    expect((await consume(t.db, clock, 'k3', rule)).count).toBe(1);
  });

  it('counts concurrent attempts without losing any', async () => {
    const clock = fixedClock('2026-01-01T00:00:00Z');
    const results = await Promise.all(
      Array.from({ length: 6 }, () => consume(t.db, clock, 'k5', rule)),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(3);
  });

  it('purges rows older than a day when writing', async () => {
    const clock = fixedClock('2026-01-01T00:00:00Z');
    await consume(t.db, clock, 'old', rule);
    clock.advance(25 * 60 * 60 * 1000);
    await consume(t.db, clock, 'fresh', rule);
    const rows = await t.db.execute(sql`select key from rate_limits where key = 'old'`);
    expect(rowsOf(rows)).toHaveLength(0);
  });
});
