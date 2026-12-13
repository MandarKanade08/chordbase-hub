import { getEnv } from '../../config/env';
import { createDb } from './client';
import type { Db, DbHandle } from './types';

export type { Db, DbHandle } from './types';

const globalForDb = globalThis as unknown as { __chordbaseDb?: Promise<DbHandle> };

/** Process-wide database (survives dev hot reloads). */
export async function getDb(): Promise<Db> {
  globalForDb.__chordbaseDb ??= createDb(getEnv().DATABASE_URL);
  return (await globalForDb.__chordbaseDb).db;
}
