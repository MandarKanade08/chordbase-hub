import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from '../../lib/auth/schema';
import { bands } from '../members/schema';
import { songs } from '../songs/schema';

// Relative imports only in schema files: drizzle-kit does not resolve tsconfig paths.
// (Importing another feature's *schema* is the one allowed cross-feature import: it declares a foreign key.)

export const eventType = pgEnum('event_type', ['rehearsal', 'jam', 'gig', 'private', 'other']);
export const eventStatus = pgEnum('event_status', ['planning', 'completed', 'cancelled']);
export const setlistStatus = pgEnum('setlist_status', ['planned', 'played', 'skipped']);
export const voteValue = pgEnum('vote_value', ['interested', 'not_interested']);

export const events = pgTable(
  'events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    bandId: uuid('band_id')
      .notNull()
      .references(() => bands.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    type: eventType('type').notNull().default('rehearsal'),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    venue: text('venue'),
    description: text('description'),
    status: eventStatus('status').notNull().default('planning'),
    /** Non-null = archived (admin). Events are never hard-deleted (X-3). */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text('updated_by')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Target of composite foreign keys: a setlist item can never point at another band's event.
    unique('events_band_id_id_key').on(t.bandId, t.id),
    index('events_band_status_starts_idx').on(t.bandId, t.status, t.startsAt),
    check('events_name_length', sql`char_length(${t.name}) between 1 and 120`),
  ],
);

export const setlistItems = pgTable(
  'setlist_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    bandId: uuid('band_id').notNull(),
    eventId: uuid('event_id').notNull(),
    songId: uuid('song_id').notNull(),
    /** 1..n without gaps. The unique key is made DEFERRABLE in the migration (ADR-0014). */
    position: integer('position').notNull(),
    status: setlistStatus('status').notNull().default('planned'),
    plannedKey: text('planned_key'),
    /** Filled when played (M5). */
    actualKey: text('actual_key'),
    planNotes: text('plan_notes'),
    performanceNotes: text('performance_notes'),
    isUnplanned: boolean('is_unplanned').notNull().default(false),
    recordedBy: text('recorded_by').references(() => user.id, { onDelete: 'restrict' }),
    recordedAt: timestamp('recorded_at', { withTimezone: true }),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text('updated_by')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'setlist_items_event_fk',
      columns: [t.bandId, t.eventId],
      foreignColumns: [events.bandId, events.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'setlist_items_song_fk',
      columns: [t.bandId, t.songId],
      foreignColumns: [songs.bandId, songs.id],
    }).onDelete('restrict'),
    unique('setlist_items_event_position_key').on(t.eventId, t.position),
    // Target of the votes' composite foreign key.
    unique('setlist_items_band_id_id_key').on(t.bandId, t.id),
    index('setlist_items_song_idx').on(t.songId),
    index('setlist_items_band_status_idx').on(t.bandId, t.status),
    check('setlist_items_position_positive', sql`${t.position} >= 1`),
    check(
      'setlist_items_played_recorded',
      sql`${t.status} <> 'played' or ${t.recordedBy} is not null`,
    ),
    check(
      'setlist_items_actual_key_when_played',
      sql`${t.actualKey} is null or ${t.status} = 'played'`,
    ),
    check('setlist_items_plan_notes_length', sql`char_length(${t.planNotes}) <= 2000`),
    check(
      'setlist_items_performance_notes_length',
      sql`char_length(${t.performanceNotes}) <= 2000`,
    ),
  ],
);

/** Informational only (ADR-0016): nothing but the event page and the export reads this table. */
export const setlistItemVotes = pgTable(
  'setlist_item_votes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    bandId: uuid('band_id').notNull(),
    setlistItemId: uuid('setlist_item_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    value: voteValue('value').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Removing a planned item removes its votes with it (BR-04.6).
    foreignKey({
      name: 'setlist_item_votes_item_fk',
      columns: [t.bandId, t.setlistItemId],
      foreignColumns: [setlistItems.bandId, setlistItems.id],
    }).onDelete('cascade'),
    // One vote per member per item (NFR-10).
    unique('setlist_item_votes_item_user_key').on(t.setlistItemId, t.userId),
  ],
);

export type EventRow = typeof events.$inferSelect;
export type SetlistItemRow = typeof setlistItems.$inferSelect;
