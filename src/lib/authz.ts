import { DomainError } from './result';
import type { RequiredRole } from './operations';

/**
 * The authenticated caller, derived on the server from the session and an *active* band
 * membership. Never built from client input (NFR-07). Deactivated members never become an Actor.
 */
export interface Actor {
  userId: string;
  bandId: string;
  role: 'admin' | 'member';
}

/**
 * Enforce an operation's required role. Call it first in every service function.
 * - `public`: anyone, returns the actor if there is one;
 * - `member`: any active member;
 * - `admin`: active admins only.
 */
export function authorize(actor: Actor | null, required: RequiredRole): Actor | null {
  if (required === 'public') return actor;
  if (!actor) throw new DomainError('UNAUTHENTICATED', 'Please sign in.');
  if (required === 'admin' && actor.role !== 'admin') {
    throw new DomainError('FORBIDDEN', 'Only admins can do this.');
  }
  return actor;
}

/** Same as `authorize`, for roles that always yield an actor. */
export function requireActor(actor: Actor | null, required: 'member' | 'admin'): Actor {
  const result = authorize(actor, required);
  if (!result) throw new DomainError('UNAUTHENTICATED', 'Please sign in.');
  return result;
}
