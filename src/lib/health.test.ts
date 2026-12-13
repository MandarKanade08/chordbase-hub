import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestDb, type TestDb } from '../test/pglite';
import { checkHealth } from './health';

describe('checkHealth', () => {
  let testDb: TestDb;
  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => {
    await testDb.close();
  });

  it('reports ok when the database answers', async () => {
    await expect(checkHealth(async () => testDb.db)).resolves.toEqual({ status: 'ok', db: 'ok' });
  });

  it('reports degraded, without error detail, when the database cannot be reached', async () => {
    const report = await checkHealth(async () => {
      throw new Error('connect ECONNREFUSED postgres://user:secret@host/db');
    });
    expect(report).toEqual({ status: 'degraded', db: 'down' });
    expect(JSON.stringify(report)).not.toContain('secret');
  });

  it('passes the underlying error to the logger callback only', async () => {
    const onError = vi.fn();
    const boom = new Error('boom');
    const report = await checkHealth(async () => {
      throw boom;
    }, onError);
    expect(onError).toHaveBeenCalledExactlyOnceWith(boom);
    expect(JSON.stringify(report)).not.toContain('boom');
  });

  it('reports degraded when the query itself fails', async () => {
    const closed = await createTestDb();
    await closed.close();
    await expect(checkHealth(async () => closed.db)).resolves.toEqual({
      status: 'degraded',
      db: 'down',
    });
  });
});
