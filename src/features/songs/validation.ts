import { z } from 'zod';
import { LIMITS } from '@/config/app';
import { DURATION_MAX_SECONDS, parseDuration } from '@/lib/music/duration';
import { isValidKey } from '@/lib/music/key';
import { SHEET_MAX_LENGTH, normalizeSheet } from '@/lib/music/sheet';
import { blankToUndefined, optionalText } from '@/lib/zod-helpers';
import { IMPORT_FIELDS, IMPORT_LIMITS, type ImportField } from './import-file';

export function isHttpUrl(value: string): boolean {
  // "https:example.com" parses as a URL but is not an address a browser opens as one.
  if (!/^https?:\/\//i.test(value.trim())) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

const optionalUrl = z.preprocess(
  blankToUndefined,
  z
    .string()
    .trim()
    .max(2000, 'Use at most 2000 characters.')
    .refine(isHttpUrl, 'Enter a link starting with http:// or https://')
    .optional(),
);

/** "rock, Live , rock" → ["rock", "live"]; accepts a comma-separated string or an array. */
export function parseTags(value: unknown): unknown {
  if (value === undefined || value === null) return [];
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : value;
  if (!Array.isArray(items)) return value;
  const seen = new Set<string>();
  for (const item of items) {
    if (typeof item !== 'string') return value;
    const tag = item.trim().toLowerCase();
    if (tag) seen.add(tag);
  }
  return [...seen];
}

const tagsSchema = z.preprocess(
  parseTags,
  z
    .array(z.string().max(30, 'Each tag can have at most 30 characters.'))
    .max(10, 'Use at most 10 tags.'),
);

const DURATION_MESSAGE = 'Enter minutes and seconds, for example 3:45 (at most 2 hours).';

/**
 * A song's length (BR-03.13). A form posts text (`3:45`, or `4` for four minutes); code that
 * already has seconds passes a number. Blank means "not known". The result is whole seconds.
 */
const optionalDuration = z.preprocess(
  (value) => {
    const given = blankToUndefined(value);
    if (typeof given !== 'string') return given;
    // Text that is not a length becomes NaN, which the number check below refuses.
    return parseDuration(given) ?? Number.NaN;
  },
  z
    .number({ message: DURATION_MESSAGE })
    .int(DURATION_MESSAGE)
    .min(1, DURATION_MESSAGE)
    .max(DURATION_MAX_SECONDS, DURATION_MESSAGE)
    .optional(),
);

/** The fields a member edits. */
const songFields = {
  title: z.string().trim().min(1, 'Enter a title.').max(200, 'Use at most 200 characters.'),
  artist: optionalText(200),
  chordUrl: optionalUrl,
  lyricsUrl: optionalUrl,
  youtubeUrl: optionalUrl,
  spotifyUrl: optionalUrl,
  genre: optionalText(60),
  tags: tagsSchema,
  preferredKey: z.preprocess(
    blankToUndefined,
    z.string().trim().refine(isValidKey, 'Use a key like G, F#m or Bb.').optional(),
  ),
  /** The song's length in seconds, typed as `3:45`. */
  duration: optionalDuration,
  notes: optionalText(4000),
};

const booleanFromForm = z.preprocess((v) => v === true || v === 'true' || v === 'on', z.boolean());

export const createSongInputSchema = z.object({
  ...songFields,
  externalSource: optionalText(40),
  externalId: optionalText(200),
  /** The member has seen the duplicate prompt and chose "Add anyway" (BR-03.1). */
  confirmNotDuplicate: booleanFromForm,
});

export const updateSongInputSchema = z.object({
  id: z.string().uuid(),
  ...songFields,
});

export const songIdInputSchema = z.object({ id: z.string().uuid() });

/** The links a member can save straight from the song page, one at a time (BR-03.8, BR-03.11). */
export const SONG_LINK_FIELDS = ['chordUrl', 'lyricsUrl'] as const;
export const setSongLinkInputSchema = songIdInputSchema.extend({
  field: z.enum(SONG_LINK_FIELDS),
  /** Blank removes the link. */
  url: optionalUrl,
});

const optionalWholeNumber = (min: number, max: number, message: string) =>
  z.preprocess(
    blankToUndefined,
    z.coerce.number({ message }).int(message).min(min, message).max(max, message).optional(),
  );

/**
 * A song's chord sheet with its optional details (FR-18). The text is normalised here (line ends,
 * tabs, trailing space); empty text means "remove the sheet".
 */
export const saveSongSheetInputSchema = z.object({
  songId: z.string().uuid(),
  body: z
    .string()
    // Generous before normalising, exact after: pasted text often carries invisible padding.
    .max(SHEET_MAX_LENGTH * 3, 'This sheet is too long.')
    .transform(normalizeSheet)
    .pipe(
      z
        .string()
        .max(SHEET_MAX_LENGTH, `Use at most ${SHEET_MAX_LENGTH.toLocaleString('en')} characters.`),
    ),
  key: z.preprocess(
    blankToUndefined,
    z.string().trim().refine(isValidKey, 'Use a key like G, F#m or Bb.').optional(),
  ),
  capo: optionalWholeNumber(0, 11, 'Choose a fret from 0 to 11.'),
  tempo: optionalWholeNumber(30, 300, 'Enter beats per minute, from 30 to 300.'),
  note: optionalText(200),
});

export const checkDuplicatesInputSchema = z.object({
  title: z.string().trim().max(200),
  artist: optionalText(200),
});

export const SONG_SORTS = ['recent', 'title', 'most_played', 'least_recent'] as const;

/** Songbook list filters, parsed leniently from the URL: a bad value falls back to its default. */
export const listSongsInputSchema = z.object({
  q: z.string().trim().max(100).catch('').default(''),
  genre: z.string().trim().max(60).optional().catch(undefined),
  tag: z.string().trim().toLowerCase().max(30).optional().catch(undefined),
  sort: z.enum(SONG_SORTS).catch('recent').default('recent'),
  neverPlayed: z
    .preprocess((v) => v === true || v === 'true' || v === '1', z.boolean())
    .catch(false),
  notPlayedDays: z.coerce.number().int().min(1).max(3650).optional().catch(undefined),
  includeArchived: z
    .preprocess((v) => v === true || v === 'true' || v === '1', z.boolean())
    .catch(false),
  /** Only archived songs (the admin's restore list). */
  archivedOnly: z
    .preprocess((v) => v === true || v === 'true' || v === '1', z.boolean())
    .catch(false),
  page: z.coerce.number().int().min(1).max(1000).catch(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(LIMITS.pageSize),
});

export type CreateSongInput = z.infer<typeof createSongInputSchema>;
export type UpdateSongInput = z.infer<typeof updateSongInputSchema>;
export type ListSongsInput = z.infer<typeof listSongsInputSchema>;
export type SaveSongSheetInput = z.infer<typeof saveSongSheetInputSchema>;

/** Online search text: at least 3 characters (BR-14.2), at most 100. */
export const onlineSearchInputSchema = z.object({
  q: z
    .string()
    .trim()
    .min(3, 'Type at least 3 characters.')
    .max(100, 'Use at most 100 characters.'),
});

/** Songbook matches shown above the online results (limit 5). */
export const songbookSearchInputSchema = z.object({
  q: z.string().trim().min(1).max(100),
});

// ---- Bulk upload (FR-20) ---------------------------------------------------------------------

/**
 * The shape of an uploaded list. The values of a song are only required to be text here: each song
 * is then checked with `createSongInputSchema`, so one bad value is an error on its row and not on
 * the whole list. Anything else that is sent along is dropped.
 */
const importValuesSchema = z.object(
  Object.fromEntries(IMPORT_FIELDS.map((field) => [field, z.string().optional()])) as Record<
    ImportField,
    z.ZodOptional<z.ZodString>
  >,
);
/** The browser's own number for a row, to match answers to rows. */
const rowNumber = z.number().int().min(0).max(1_000_000);
const uniqueRows = (rows: { row: number }[]) =>
  new Set(rows.map((r) => r.row)).size === rows.length;

const importList = <T extends { row: z.ZodNumber }>(shape: T) =>
  z.object({
    songs: z
      .array(z.object(shape))
      .min(1, 'Choose at least one song.')
      .max(IMPORT_LIMITS.rows, `Upload at most ${IMPORT_LIMITS.rows} songs at a time.`),
  });

export const checkImportInputSchema = importList({
  row: rowNumber,
  values: importValuesSchema,
}).refine((list) => uniqueRows(list.songs), 'Every row needs its own number.');

export const importSongsInputSchema = importList({
  row: rowNumber,
  values: importValuesSchema,
  /** Songs of the Songbook the member was shown beside this row when they chose to add it anyway. */
  seen: z.array(z.string().uuid()).max(IMPORT_LIMITS.matches),
  /** The member was shown that this song is in the list more than once, and wants both. */
  repeatOk: z.boolean(),
}).refine((list) => uniqueRows(list.songs), 'Every row needs its own number.');

export type CheckImportInput = z.infer<typeof checkImportInputSchema>;
export type ImportSongsInput = z.infer<typeof importSongsInputSchema>;
