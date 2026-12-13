import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '../test/pglite';
import { bands } from './schema';

/** Constraint tests run against the REAL migrations (ADR-0011, spec 06). */
describe('bands table (migration 0000)', () => {
  let testDb: TestDb;
  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => {
    await testDb.close();
  });

  it('applies defaults: random id, UTC, member limit 8, created_at', async () => {
    const [band] = await testDb.db.insert(bands).values({ name: 'The Band' }).returning();
    expect(band?.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(band?.timeZone).toBe('UTC');
    expect(band?.memberLimit).toBe(8);
    expect(band?.createdAt).toBeInstanceOf(Date);
  });

  it('requires a name', async () => {
    await expect(testDb.db.insert(bands).values({} as never)).rejects.toThrow();
  });

  it.each([0, 21])('rejects member_limit %i (must be 1-20)', async (memberLimit) => {
    await expect(
      testDb.db.insert(bands).values({ name: `Bad ${memberLimit}`, memberLimit }),
    ).rejects.toThrow();
  });

  it.each([1, 20])('accepts member_limit %i at the boundary', async (memberLimit) => {
    const [band] = await testDb.db
      .insert(bands)
      .values({ name: `Edge ${memberLimit}`, memberLimit })
      .returning();
    const [found] = await testDb.db.select().from(bands).where(eq(bands.id, band!.id));
    expect(found?.memberLimit).toBe(memberLimit);
  });
});

describe('test harness', () => {
  it('gives every call a fresh, isolated database', async () => {
    const a = await createTestDb();
    const b = await createTestDb();
    await a.db.insert(bands).values({ name: 'Only in A' });
    expect(await a.db.select().from(bands)).toHaveLength(1);
    expect(await b.db.select().from(bands)).toHaveLength(0);
    await a.close();
    await b.close();
  });
});
