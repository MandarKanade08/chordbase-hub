/**
 * Registry of every command (Server Action) and the role it requires (ADR-0005, spec 05).
 * `authz.matrix.test.ts` (M1) iterates this registry, so every registered command is exercised
 * against every caller type. Each Server Action must call `defineOperation` for its name.
 */
export type RequiredRole = 'public' | 'member' | 'admin';

export interface OperationMeta {
  /** Unique, e.g. `songs.create`. */
  name: string;
  role: RequiredRole;
  /** Spec reference, e.g. `FR-03`. */
  fr: string;
}

const registry = new Map<string, OperationMeta>();

/** Generic so callers keep the literal role type (`OPS.x.role` is `'admin'`, not `RequiredRole`). */
export function defineOperation<R extends RequiredRole>(
  meta: OperationMeta & { role: R },
): OperationMeta & { role: R } {
  // The dev server re-runs a service module whenever it is edited, which registers its
  // operations again. Only there is a repeat accepted (the newer definition wins); tests and
  // production still refuse it, so two commands can never share one authorisation entry.
  if (registry.has(meta.name) && process.env.NODE_ENV !== 'development') {
    throw new Error(`Operation already registered: ${meta.name}`);
  }
  registry.set(meta.name, meta);
  return meta;
}

export function listOperations(): OperationMeta[] {
  return [...registry.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Test helper. */
export function clearOperationsForTest(): void {
  registry.clear();
}
