/**
 * Apply SQL migrations from ./drizzle to DATABASE_URL (Postgres) or, if unset, to the embedded
 * PGlite dev database. Migrations are explicit: they never run automatically at request time.
 *   npm run db:migrate
 */
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { parseEnv } from '../src/config/env';
import { createDb } from '../src/lib/db/client';

async function main() {
  const env = parseEnv(process.env as Record<string, string | undefined>);
  const handle = await createDb(env.DATABASE_URL);
  try {
    if (handle.kind === 'postgres') {
      await migratePg(handle.db as never, { migrationsFolder: './drizzle' });
    } else {
      await migratePglite(handle.db as never, { migrationsFolder: './drizzle' });
    }
    console.log(`Migrations applied (${handle.kind}).`);
  } finally {
    await handle.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
