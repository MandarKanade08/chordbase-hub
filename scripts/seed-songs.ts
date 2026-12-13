/**
 * Add the starter songbook (src/features/songs/starter-songbook.ts) to every band in the database,
 * as that band's first active admin (BR-03.12). Safe to run in production and safe to run again:
 * songs a band already has are skipped. The same thing an admin does with one button under
 * Settings → Starter songbook.
 *   npm run db:seed:songs
 * Uses DATABASE_URL, or the embedded dev database when it is not set (stop the dev server first:
 * the embedded database allows one process at a time).
 */
import { and, asc, eq } from 'drizzle-orm';
import { parseEnv } from '../src/config/env';
import { bandMembers, bands } from '../src/features/members/schema';
import { addStarterSongbook } from '../src/features/songs/service';
import { STARTER_SONGS } from '../src/features/songs/starter-songbook';
import { systemClock } from '../src/lib/clock';
import { createDb } from '../src/lib/db/client';
import type { Db } from '../src/lib/db/types';

async function main() {
  const env = parseEnv(process.env as Record<string, string | undefined>);
  const handle = await createDb(env.DATABASE_URL);
  const db = handle.db as unknown as Db;
  try {
    const allBands = await db.select().from(bands).orderBy(asc(bands.createdAt));
    if (allBands.length === 0) {
      console.log('No band exists yet. Create one at /setup first, then run this again.');
      return;
    }
    for (const band of allBands) {
      const [admin] = await db
        .select({ userId: bandMembers.userId })
        .from(bandMembers)
        .where(
          and(
            eq(bandMembers.bandId, band.id),
            eq(bandMembers.role, 'admin'),
            eq(bandMembers.active, true),
          ),
        )
        .orderBy(asc(bandMembers.joinedAt))
        .limit(1);
      if (!admin) {
        console.log(`${band.name}: skipped, it has no active admin.`);
        continue;
      }
      const result = await addStarterSongbook({
        db,
        clock: systemClock,
        actor: { userId: admin.userId, bandId: band.id, role: 'admin' },
      });
      console.log(
        `${band.name}: added ${result.added} of ${STARTER_SONGS.length} starter songs (${result.skipped} already there).`,
      );
    }
  } finally {
    await handle.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
