import { mkdirSync } from 'node:fs';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from '../../db/schema';
import type { DbHandle } from './types';

/** Directory of the embedded dev database (git-ignored). */
export const PGLITE_DIR = './.data/pglite';

/**
 * Create a database handle.
 * - `databaseUrl` set  -> standard PostgreSQL over TCP (Neon's pooled string works as-is; ADR-0003/0010).
 * - unset              -> embedded PGlite persisted in `.data/pglite` (development only).
 * PGlite is imported dynamically so production never loads it.
 */
export async function createDb(databaseUrl: string | undefined): Promise<DbHandle> {
  if (databaseUrl) {
    const pool = new Pool({ connectionString: databaseUrl, max: 5 });
    return {
      db: drizzlePg(pool, { schema }),
      kind: 'postgres',
      close: () => pool.end(),
    };
  }
  const [{ PGlite }, { drizzle }] = await Promise.all([
    import('@electric-sql/pglite'),
    import('drizzle-orm/pglite'),
  ]);
  mkdirSync(PGLITE_DIR, { recursive: true });
  const client = new PGlite(PGLITE_DIR);
  return {
    db: drizzle(client, { schema }),
    kind: 'pglite',
    close: () => client.close(),
  };
}
