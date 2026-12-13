import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from '../../lib/auth/schema';

// Relative imports only in schema files: drizzle-kit does not resolve tsconfig paths.

/** The tenant. Every business row carries `band_id` (spec 04, principle 3). */
export const bands = pgTable(
  'bands',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    /** IANA time zone used to display dates (X-9). */
    timeZone: text('time_zone').notNull().default('UTC'),
    memberLimit: integer('member_limit').notNull().default(8),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('bands_member_limit_range', sql`${t.memberLimit} between 1 and 20`)],
);

export const memberRole = pgEnum('member_role', ['admin', 'member']);
export const invitationKind = pgEnum('invitation_kind', ['invite', 'password_reset']);

/** A user belongs to exactly one band in this version (unique `user_id`). */
export const bandMembers = pgTable(
  'band_members',
  {
    bandId: uuid('band_id')
      .notNull()
      .references(() => bands.id, { onDelete: 'restrict' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    role: memberRole('role').notNull().default('member'),
    active: boolean('active').notNull().default(true),
    /** Key of a built-in picture (src/lib/avatars); null = initials. */
    avatar: text('avatar'),
    /** What the member plays or sings, free text, e.g. "Lead guitar, vocals". */
    instruments: text('instruments'),
    bio: text('bio'),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.bandId, t.userId] }),
    uniqueIndex('band_members_user_id_key').on(t.userId),
    check('band_members_avatar_length', sql`char_length(${t.avatar}) <= 40`),
    check('band_members_instruments_length', sql`char_length(${t.instruments}) <= 80`),
    check('band_members_bio_length', sql`char_length(${t.bio}) <= 500`),
  ],
);

/** Invite and password-reset links. Only the SHA-256 of the token is stored (ADR-0004). */
export const invitations = pgTable(
  'invitations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    bandId: uuid('band_id')
      .notNull()
      .references(() => bands.id, { onDelete: 'restrict' }),
    kind: invitationKind('kind').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    email: text('email'),
    role: memberRole('role').notNull().default('member'),
    /** Set for `password_reset`: the member whose password the link resets. */
    targetUserId: text('target_user_id').references(() => user.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'invitations_reset_has_target',
      sql`(${t.kind} = 'password_reset') = (${t.targetUserId} is not null)`,
    ),
  ],
);
