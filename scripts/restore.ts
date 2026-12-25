/**
 * Load a band export into an EMPTY, migrated database (disaster recovery, BR-12.3).
 *   RESTORE_ADMIN_PASSWORD="a new password" npm run db:restore -- export.json
 * The first active admin gets that password; every other member needs a reset link from the
 * Members page. Refuses to run when the database already holds data.
 */
import { readFile } from 'node:fs/promises';
import { parseEnv } from '../src/config/env';
import { parseExport, restoreExport } from '../src/lib/backup/restore';
import { createDb } from '../src/lib/db/client';

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error('Usage: npm run db:restore -- <export.json>');
  const adminPassword = process.env.RESTORE_ADMIN_PASSWORD;
  if (!adminPassword) {
    throw new Error(
      'Set RESTORE_ADMIN_PASSWORD (at least 10 characters): it becomes the password of the first admin.',
    );
  }
  const data = parseExport(await readFile(file, 'utf8'));
  const env = parseEnv(process.env as Record<string, string | undefined>);
  const handle = await createDb(env.DATABASE_URL);
  try {
    const summary = await restoreExport(handle.db, data, { adminPassword });
    console.log(
      `Restored (${handle.kind}): ${summary.members} members, ${summary.songs} songs, ${summary.events} events, ` +
        `${summary.setlistItems} setlist entries, ${summary.votes} votes, ${summary.playlists} personal playlists.`,
    );
    console.log(
      `Sign in with the login ID ${summary.signInLoginId ?? 'of an admin'} and the password you set.`,
    );
    console.log('Other members: issue a password-reset link from the Members page.');
  } finally {
    await handle.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
