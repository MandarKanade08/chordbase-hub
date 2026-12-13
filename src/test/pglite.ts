import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import * as schema from '../db/schema';
import type { Db } from '../lib/db/types';

export const MIGRATIONS_DIR = fileURLToPath(new URL('../../drizzle', import.meta.url));

export interface TestDb {
  db: Db;
  client: PGlite;
  close(): Promise<void>;
}

/**
 * Fresh in-memory Postgres (PGlite) with the real migrations applied (ADR-0011).
 * No network, no Docker, no accounts. Create one per test file (or per test for isolation).
 */
export async function createTestDb(): Promise<TestDb> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
  return { db: db as unknown as Db, client, close: () => client.close() };
}

/** `db.execute()` is driver-agnostic and untyped; tests read raw rows through this helper. */
export function rowsOf<T = Record<string, unknown>>(result: unknown): T[] {
  return (result as { rows: T[] }).rows;
}
