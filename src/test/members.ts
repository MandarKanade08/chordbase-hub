import { fixedClock } from '@/lib/clock';
import type { Db } from '@/lib/db/types';
import type { Actor } from '@/lib/authz';
import { acceptInvite, createInvite, resolveActor, setupBand } from '@/features/members/service';
import type { ServiceCtx } from '@/features/members/service';
import { createCredentialUser } from '@/lib/auth/accounts';
import { loginIdBase, uniqueLoginId } from '@/lib/auth/login-id';
import { bandMembers, bands } from '@/features/members/schema';
import { createTestDb } from './pglite';

export const PASSWORD = 'correct horse battery';
export const START = '2026-01-15T10:00:00Z';

export interface World {
  db: Db;
  clock: ReturnType<typeof fixedClock>;
  admin: Actor;
  band: string;
  ctx(actor: Actor | null): ServiceCtx;
  /**
   * Add an active member through the real invite flow. Their login ID comes from the email, by
   * the rule that gave existing members theirs: "bob@x" -> "bob"; a name too short to be an ID
   * ("bo@x") -> "member", then "member2"…
   */
  addMember(email: string, name?: string): Promise<Actor>;
  close(): Promise<void>;
}

/** A fresh database with one band and its admin, created through the real setup service. */
export async function createWorld(): Promise<World> {
  const { db, close } = await createTestDb();
  const clock = fixedClock(START);
  const ctx = (actor: Actor | null): ServiceCtx => ({ db, clock, actor });
  const { userId, bandId } = await setupBand(
    ctx(null),
    {
      bandName: 'The Testers',
      timeZone: 'UTC',
      name: 'Ada Admin',
      loginId: 'ada',
      email: 'ada@example.com',
      password: PASSWORD,
    },
    { setupToken: undefined },
  );
  const admin: Actor = { userId, bandId, role: 'admin' };
  const loginIds = new Set(['ada']);
  return {
    db,
    clock,
    admin,
    band: bandId,
    ctx,
    close,
    async addMember(email, name = 'Member') {
      const invite = await createInvite(ctx(admin), {});
      const { userId: id } = await acceptInvite(ctx(null), {
        token: invite.token,
        name,
        loginId: uniqueLoginId(loginIdBase(email), loginIds),
        email,
        password: PASSWORD,
        clientKey: `test-${email}`,
      });
      const actor = await resolveActor(db, id);
      if (!actor) throw new Error('member was not created');
      return actor;
    },
  };
}

/** A second band with its own admin, to prove bands never see each other's data. */
export async function addOtherBand(w: World, name = 'Other Band'): Promise<Actor> {
  const [band] = await w.db.insert(bands).values({ name }).returning();
  if (!band) throw new Error('band was not created');
  const { id: userId } = await createCredentialUser(w.db, w.clock, {
    name: 'Olga Other',
    loginId: `olga-${band.id.slice(0, 8)}`,
    email: `olga-${band.id.slice(0, 8)}@example.com`,
    password: PASSWORD,
  });
  await w.db.insert(bandMembers).values({ bandId: band.id, userId, role: 'admin' });
  return { userId, bandId: band.id, role: 'admin' };
}
