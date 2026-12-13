import { sql } from 'drizzle-orm';
import type { Db } from './db/types';

export interface HealthReport {
  status: 'ok' | 'degraded';
  db: 'ok' | 'down';
}

/**
 * Liveness + DB reachability. The report exposes no data and no error detail (NFR-17);
 * the underlying error goes only to `onError` (a server-side log).
 */
export async function checkHealth(
  getDb: () => Promise<Db>,
  onError: (error: unknown) => void = () => {},
): Promise<HealthReport> {
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
    return { status: 'ok', db: 'ok' };
  } catch (error) {
    onError(error);
    return { status: 'degraded', db: 'down' };
  }
}
