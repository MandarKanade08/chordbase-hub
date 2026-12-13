import type { Actor } from '../authz';
import { getUserSummaries } from '../auth/accounts';
import type { Clock } from '../clock';
import type { Db } from '../db/types';
import { activityEvents } from './schema';

export interface ActivityInput {
  /** e.g. `song.added` (FR-13). */
  verb: string;
  entityType: string;
  entityId?: string;
  /** Builds the snapshot text from the actor's display name. */
  summary: (actorName: string) => string;
}

/**
 * Append an activity row. Call it inside the same transaction as the mutation (pass the
 * transaction handle as `db`) so the log never disagrees with the data.
 */
export async function recordActivity(
  db: Db,
  clock: Clock,
  actor: Actor,
  input: ActivityInput,
): Promise<void> {
  const name = (await getUserSummaries(db, [actor.userId])).get(actor.userId)?.name ?? 'Someone';
  await db.insert(activityEvents).values({
    bandId: actor.bandId,
    actorId: actor.userId,
    verb: input.verb,
    entityType: input.entityType,
    entityId: input.entityId,
    summary: input.summary(name),
    createdAt: clock.now(),
  });
}
