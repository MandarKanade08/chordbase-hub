import { eq } from 'drizzle-orm';
import type { Clock } from '../clock';
import type { Db } from '../db/types';
import { appSettings } from './schema';

export async function getSetting(db: Db, key: string): Promise<string | null> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, key));
  return row?.value ?? null;
}

export async function setSetting(
  db: Db,
  clock: Clock,
  key: string,
  value: string,
  userId: string,
): Promise<void> {
  const values = { value, updatedBy: userId, updatedAt: clock.now() };
  await db
    .insert(appSettings)
    .values({ key, ...values })
    .onConflictDoUpdate({ target: appSettings.key, set: values });
}

export async function deleteSetting(db: Db, key: string): Promise<void> {
  await db.delete(appSettings).where(eq(appSettings.key, key));
}
