import type { Actor } from '@/lib/authz';
import type { Clock } from '@/lib/clock';
import type { Db } from '@/lib/db/types';
import { defineOperation } from '@/lib/operations';

export interface EventsCtx {
  db: Db;
  clock: Clock;
  actor: Actor | null;
}

export const OPS = {
  list: defineOperation({ name: 'events.list', role: 'member', fr: 'FR-06' }),
  get: defineOperation({ name: 'events.get', role: 'member', fr: 'FR-06' }),
  create: defineOperation({ name: 'events.create', role: 'member', fr: 'FR-06' }),
  update: defineOperation({ name: 'events.update', role: 'member', fr: 'FR-06' }),
  setStatus: defineOperation({ name: 'events.setStatus', role: 'member', fr: 'FR-06' }),
  archive: defineOperation({ name: 'events.archive', role: 'admin', fr: 'FR-06' }),
  restore: defineOperation({ name: 'events.restore', role: 'admin', fr: 'FR-06' }),
  addItem: defineOperation({ name: 'setlist.add', role: 'member', fr: 'FR-07' }),
  updateItem: defineOperation({ name: 'setlist.update', role: 'member', fr: 'FR-07' }),
  reorder: defineOperation({ name: 'setlist.reorder', role: 'member', fr: 'FR-07' }),
  removeItem: defineOperation({ name: 'setlist.remove', role: 'member', fr: 'FR-07' }),
  recordPerformance: defineOperation({ name: 'performance.record', role: 'member', fr: 'FR-08' }),
  addUnplanned: defineOperation({ name: 'performance.addUnplanned', role: 'member', fr: 'FR-08' }),
  castVote: defineOperation({ name: 'votes.cast', role: 'member', fr: 'FR-04' }),
} as const;
