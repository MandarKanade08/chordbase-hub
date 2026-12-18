import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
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

/**
 * A member's own list of Songbook songs (FR-19, ADR-0024). It belongs to `owner_id` and to nobody
 * else: every read and write in the service filters by it. No audit columns naming other people:
 * only the owner ever touches the row.
 */
export const playlists = pgTable(
  'playlists',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    bandId: uuid('band_id')
      .notNull()
      .references(() => bands.id, { onDelete: 'restrict' }),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Target of the items' composite foreign key: an item can never point at another band's list.
    unique('playlists_band_id_id_key').on(t.bandId, t.id),
    index('playlists_owner_idx').on(t.bandId, t.ownerId),
    check('playlists_name_length', sql`char_length(${t.name}) between 1 and 80`),
  ],
);

/**
 * A song in a playlist: a reference to the band's song, never a copy (BR-19.3). Nothing here is
 * read by the play statistics, which come from `setlist_items` alone (BR-19.8).
 */
export const playlistItems = pgTable(
  'playlist_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    bandId: uuid('band_id').notNull(),
    playlistId: uuid('playlist_id').notNull(),
    songId: uuid('song_id').notNull(),
    /** 1..n without gaps. The unique key is made DEFERRABLE in the migration (as in ADR-0014). */
    position: integer('position').notNull(),
    /** The owner's own reminder for this song in this list. */
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Deleting a playlist deletes its entries with it (BR-19.6).
    foreignKey({
      name: 'playlist_items_playlist_fk',
      columns: [t.bandId, t.playlistId],
      foreignColumns: [playlists.bandId, playlists.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'playlist_items_song_fk',
      columns: [t.bandId, t.songId],
      foreignColumns: [songs.bandId, songs.id],
    }).onDelete('restrict'),
    unique('playlist_items_playlist_position_key').on(t.playlistId, t.position),
    // A song is in a playlist at most once (BR-19.4).
    unique('playlist_items_playlist_song_key').on(t.playlistId, t.songId),
    check('playlist_items_position_positive', sql`${t.position} >= 1`),
    check('playlist_items_note_length', sql`char_length(${t.note}) <= 200`),
  ],
);

export type PlaylistRow = typeof playlists.$inferSelect;
export type PlaylistItemRow = typeof playlistItems.$inferSelect;
