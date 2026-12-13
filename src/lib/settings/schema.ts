import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { user } from '../auth/schema';

/**
 * Deployment-level settings an admin can change in the app (one band per deployment).
 * Environment variables always win where both exist. Never store secrets here.
 */
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedBy: text('updated_by').references(() => user.id),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
});
