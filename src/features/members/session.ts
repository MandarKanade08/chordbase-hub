import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { getAuth } from '@/lib/auth/server';
import type { Actor } from '@/lib/authz';
import { systemClock } from '@/lib/clock';
import { getDb } from '@/lib/db';
import { getOwnAccount, resolveActor, type OwnAccount, type ServiceCtx } from './service';

// Request-scoped session helpers (Next.js only). The pure rules live in service.ts / lib/authz.ts.

export interface CurrentUser {
  /** Who is signed in: name, login ID, optional email and the profile shown to the band. */
  user: OwnAccount;
  sessionToken: string;
  /** Active band membership; `null` when not a member or deactivated (BR-01.7). */
  actor: Actor | null;
}

/** The signed-in user (validated against the database on every request), or null. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Reading the request headers first marks the page as dynamic, so it is never prerendered
  // at build time (where there is no session, and no production environment).
  const requestHeaders = await headers();
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const db = await getDb();
  const [account, actor] = await Promise.all([
    getOwnAccount(db, session.user.id),
    resolveActor(db, session.user.id),
  ]);
  if (!account) return null;
  return { user: account, sessionToken: session.session.token, actor };
});

/** Page guard: signed-in active member, else redirect (sign-in, or "no access"). */
export async function requireMember(): Promise<CurrentUser & { actor: Actor }> {
  const current = await getCurrentUser();
  if (!current) redirect('/login');
  if (!current.actor) redirect('/no-access');
  return { ...current, actor: current.actor };
}

export async function requireAdmin(): Promise<CurrentUser & { actor: Actor }> {
  const current = await requireMember();
  if (current.actor.role !== 'admin') redirect('/home');
  return current;
}

/** Service context for a Server Action. The actor comes from the session, never from the form. */
export async function getServiceCtx(): Promise<ServiceCtx> {
  const current = await getCurrentUser();
  return { db: await getDb(), clock: systemClock, actor: current?.actor ?? null };
}

/**
 * Throttling key for this client (hashed before storage). Headers the hosting platform sets itself
 * come first: on Vercel a visitor cannot make these up. `x-forwarded-for` is the fallback for
 * other hosts; behind a proxy that passes a visitor's own header through it can be forged, which
 * is why sign-in also has a per-account limit (SIGN_IN_ACCOUNT_RULE).
 */
export async function getClientKey(): Promise<string> {
  const h = await headers();
  const first = (name: string) => h.get(name)?.split(',')[0]?.trim();
  return (
    first('x-vercel-forwarded-for') || first('x-real-ip') || first('x-forwarded-for') || 'unknown'
  );
}
