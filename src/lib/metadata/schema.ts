import { jsonb, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';

/** Cached public catalogue results by normalised query (spec 04). Holds no member or band data. */
export const metadataCache = pgTable(
  'metadata_cache',
  {
    provider: text('provider').notNull(),
    queryKey: text('query_key').notNull(),
    results: jsonb('results').$type<unknown[]>().notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.queryKey] })],
);
