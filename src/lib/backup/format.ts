import { z } from 'zod';
import { DURATION_MAX_SECONDS } from '../music/duration';
import { isValidKey } from '../music/key';
import { SHEET_MAX_LENGTH } from '../music/sheet';

// The published export format (FR-12, BR-12.1). `exportVersion` changes whenever a field is added,
// removed or renamed, so `db:restore` can refuse a file it does not understand.
// Deliberately absent: passwords, password hashes, sessions, invitation and reset tokens, the
// metadata cache and the activity log.

// Version 2 (ADR-0020, ADR-0021): members gained `loginId`, an optional `email` and their profile;
// songs lost `status` and gained `lyricsUrl`. Version 3 (ADR-0022): chord sheets (`songSheets`).
// Version 4 (ADR-0024): members' personal playlists (`playlists`, `playlistItems`).
// Version 5 (BR-03.13): songs gained `durationSeconds`.
// Version 1 to 4 files are still accepted by restore.
export const EXPORT_VERSION = 5;

const isoDate = z.string().datetime({ offset: true });
const nullableText = z.string().nullable();

// A file handed to `db:restore` is input like any other (X-7): what the app would refuse in a form,
// restore refuses too. The app only ever writes values that pass these, so its own exports do.
const nullableLink = z
  .string()
  .max(2000)
  .refine((v) => /^https?:\/\//i.test(v) && URL.canParse(v), 'must be an http(s) address')
  .nullable();
const nullableKey = z.string().refine(isValidKey, 'must be a key such as G, F#m or Bb').nullable();
const timeZone = z.string().refine((zone) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}, 'must be an IANA time zone such as Asia/Kolkata');

export const exportSchema = z.object({
  exportVersion: z.literal(EXPORT_VERSION),
  exportedAt: isoDate,
  band: z.object({
    id: z.string().uuid(),
    name: z.string(),
    timeZone,
    memberLimit: z.number().int(),
    createdAt: isoDate,
  }),
  members: z.array(
    z.object({
      userId: z.string(),
      name: z.string(),
      loginId: z.string(),
      /** `null` for a member who has no email address. */
      email: nullableText,
      avatar: nullableText,
      instruments: nullableText,
      bio: nullableText,
      role: z.enum(['admin', 'member']),
      active: z.boolean(),
      joinedAt: isoDate,
    }),
  ),
  songs: z.array(
    z.object({
      id: z.string().uuid(),
      title: z.string(),
      artist: nullableText,
      chordUrl: nullableLink,
      lyricsUrl: nullableLink,
      youtubeUrl: nullableLink,
      spotifyUrl: nullableLink,
      genre: nullableText,
      tags: z.array(z.string()),
      preferredKey: nullableKey,
      /** Length in whole seconds; `null` = not known. */
      durationSeconds: z.number().int().min(1).max(DURATION_MAX_SECONDS).nullable(),
      notes: nullableText,
      externalSource: nullableText,
      externalId: nullableText,
      archivedAt: isoDate.nullable(),
      createdBy: z.string(),
      createdAt: isoDate,
      updatedBy: z.string(),
      updatedAt: isoDate,
    }),
  ),
  /** Chord sheets (FR-18): at most one per song. They can hold lyrics, so treat the file as private. */
  songSheets: z.array(
    z.object({
      songId: z.string().uuid(),
      body: z.string().min(1).max(SHEET_MAX_LENGTH),
      key: nullableKey,
      capo: z.number().int().min(0).max(11).nullable(),
      tempo: z.number().int().min(30).max(300).nullable(),
      note: nullableText,
      createdBy: z.string(),
      createdAt: isoDate,
      updatedBy: z.string(),
      updatedAt: isoDate,
    }),
  ),
  events: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      type: z.enum(['rehearsal', 'jam', 'gig', 'private', 'other']),
      startsAt: isoDate,
      venue: nullableText,
      description: nullableText,
      status: z.enum(['planning', 'completed', 'cancelled']),
      archivedAt: isoDate.nullable(),
      createdBy: z.string(),
      createdAt: isoDate,
      updatedBy: z.string(),
      updatedAt: isoDate,
    }),
  ),
  setlistItems: z.array(
    z.object({
      id: z.string().uuid(),
      eventId: z.string().uuid(),
      songId: z.string().uuid(),
      position: z.number().int().min(1),
      status: z.enum(['planned', 'played', 'skipped']),
      plannedKey: nullableKey,
      actualKey: nullableKey,
      planNotes: nullableText,
      performanceNotes: nullableText,
      isUnplanned: z.boolean(),
      recordedBy: nullableText,
      recordedAt: isoDate.nullable(),
      createdBy: z.string(),
      createdAt: isoDate,
      updatedBy: z.string(),
      updatedAt: isoDate,
    }),
  ),
  votes: z.array(
    z.object({
      id: z.string().uuid(),
      setlistItemId: z.string().uuid(),
      userId: z.string(),
      value: z.enum(['interested', 'not_interested']),
      createdAt: isoDate,
      updatedAt: isoDate,
    }),
  ),
  /**
   * Members' personal playlists (FR-19). In the app only the owner sees them; they are in the file
   * so that a restore does not lose them. One more reason to keep the file private.
   */
  playlists: z.array(
    z.object({
      id: z.string().uuid(),
      ownerId: z.string(),
      name: z.string().min(1).max(80),
      createdAt: isoDate,
      updatedAt: isoDate,
    }),
  ),
  playlistItems: z.array(
    z.object({
      id: z.string().uuid(),
      playlistId: z.string().uuid(),
      songId: z.string().uuid(),
      position: z.number().int().min(1),
      note: z.string().max(200).nullable(),
      createdAt: isoDate,
      updatedAt: isoDate,
    }),
  ),
});

export type BandExport = z.infer<typeof exportSchema>;
