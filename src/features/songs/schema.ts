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

// Relative imports only in schema files: drizzle-kit does not resolve tsconfig paths.
// (Importing another feature's *schema* is the one allowed cross-feature import: it declares a foreign key.)

export const songs = pgTable(
  'songs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    bandId: uuid('band_id')
      .notNull()
      .references(() => bands.id, { onDelete: 'restrict' }),
    title: text('title').notNull(),
    artist: text('artist'),
    /** Set by the service from title/artist, never by the client (spec 04, Normalisation). */
    normalizedTitle: text('normalized_title').notNull(),
    normalizedArtist: text('normalized_artist').notNull().default(''),
    chordUrl: text('chord_url'),
    lyricsUrl: text('lyrics_url'),
    youtubeUrl: text('youtube_url'),
    spotifyUrl: text('spotify_url'),
    genre: text('genre'),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    preferredKey: text('preferred_key'),
    /** How long the song runs, in whole seconds; null = not known (BR-03.13). */
    durationSeconds: integer('duration_seconds'),
    notes: text('notes'),
    /** Where metadata came from (e.g. musicbrainz + recording id). Informational only (FR-14). */
    externalSource: text('external_source'),
    externalId: text('external_id'),
    /** Non-null = archived. A timestamp, so nothing else about the song changes when it is archived. */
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
    // Target of composite foreign keys (setlist items, M4): rows can never point at another band's song.
    unique('songs_band_id_id_key').on(t.bandId, t.id),
    // Duplicate checks. Deliberately NOT unique: covers and arrangements are allowed (BR-03.1).
    index('songs_band_normalized_idx').on(t.bandId, t.normalizedTitle, t.normalizedArtist),
    index('songs_band_archived_idx').on(t.bandId, t.archivedAt),
    check('songs_title_length', sql`char_length(${t.title}) between 1 and 200`),
    check('songs_tags_max', sql`cardinality(${t.tags}) <= 10`),
    // Two hours at most (DURATION_MAX_SECONDS); a null passes, as for every check.
    check('songs_duration_range', sql`${t.durationSeconds} between 1 and 7200`),
  ],
);

/**
 * A song's chord sheet (FR-18, ADR-0022): plain text the band types or pastes, with a few optional
 * details shown above it. At most one per song. Kept out of `songs` so list queries never carry
 * the text. Private to the band like every other row; never part of anything public.
 */
export const songSheets = pgTable(
  'song_sheets',
  {
    songId: uuid('song_id').primaryKey(),
    bandId: uuid('band_id')
      .notNull()
      .references(() => bands.id, { onDelete: 'restrict' }),
    /** The sheet as typed. Line breaks are `\n`. */
    body: text('body').notNull(),
    /** The key the sheet is written in, e.g. `Am` (may differ from the song's preferred key). */
    key: text('key'),
    /** Capo fret; 0 or null = no capo. */
    capo: integer('capo'),
    /** Beats per minute. */
    tempo: integer('tempo'),
    /** Anything else worth knowing before playing: tuning, strumming, who starts. */
    note: text('note'),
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
    // A sheet can only belong to a song of the same band.
    foreignKey({
      name: 'song_sheets_song_fk',
      columns: [t.bandId, t.songId],
      foreignColumns: [songs.bandId, songs.id],
    }).onDelete('cascade'),
    check('song_sheets_body_length', sql`char_length(${t.body}) between 1 and 20000`),
    check('song_sheets_capo_range', sql`${t.capo} between 0 and 11`),
    check('song_sheets_tempo_range', sql`${t.tempo} between 30 and 300`),
    check('song_sheets_note_length', sql`char_length(${t.note}) <= 200`),
  ],
);

export type SongRow = typeof songs.$inferSelect;
export type SongSheetRow = typeof songSheets.$inferSelect;
