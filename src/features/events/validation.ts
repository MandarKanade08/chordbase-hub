import { z } from 'zod';
import { createSongInputSchema } from '@/features/songs';
import { LIMITS } from '@/config/app';
import { isValidKey } from '@/lib/music/key';
import { blankToUndefined, optionalText } from '@/lib/zod-helpers';

export const EVENT_TYPES = ['rehearsal', 'jam', 'gig', 'private', 'other'] as const;
export const EVENT_STATUSES = ['planning', 'completed', 'cancelled'] as const;
export const eventTypeSchema = z.enum(EVENT_TYPES);
export const eventStatusSchema = z.enum(EVENT_STATUSES);
export type EventType = z.infer<typeof eventTypeSchema>;
export type EventStatus = z.infer<typeof eventStatusSchema>;

const idSchema = z.string().uuid();
const formBoolean = z.preprocess(
  (v) => v === true || v === 'true' || v === 'on' || v === '1',
  z.boolean(),
);

const eventFields = {
  name: z.string().trim().min(1, 'Enter a name.').max(120, 'Use at most 120 characters.'),
  type: eventTypeSchema.default('rehearsal'),
  /** Wall-clock time in the band's zone, as a datetime-local input posts it. */
  startsAt: z.string().trim().min(1, 'Choose a date and time.').max(40),
  venue: optionalText(200),
  description: optionalText(2000),
};

export const COPY_SOURCES = ['event', 'playlist'] as const;
export type CopySource = { kind: (typeof COPY_SOURCES)[number]; id: string };

/**
 * "Start the setlist from" on the create form (BR-06.6): `event:<id>` or `playlist:<id>`, as the
 * select posts it. Blank means an empty setlist.
 */
const copyFrom = z.preprocess(
  blankToUndefined,
  z
    .string()
    .trim()
    .max(60)
    .transform((value, ctx): CopySource => {
      const [kind, id, ...rest] = value.split(':');
      if (
        rest.length === 0 &&
        (kind === 'event' || kind === 'playlist') &&
        idSchema.safeParse(id).success
      ) {
        return { kind, id: id as string };
      }
      ctx.addIssue({ code: 'custom', message: 'Choose a setlist or a playlist from the list.' });
      return z.NEVER;
    })
    .optional(),
);

export const createEventInputSchema = z.object({ ...eventFields, copyFrom });
export const updateEventInputSchema = z.object({ id: idSchema, ...eventFields });
export const eventIdInputSchema = z.object({ id: idSchema });
export const setEventStatusInputSchema = z.object({
  id: idSchema,
  status: eventStatusSchema,
  /** When completing: turn songs still `planned` into `skipped` (BR-06.3). */
  markRemainingSkipped: formBoolean.default(false),
});

export const EVENT_SCOPES = ['upcoming', 'past'] as const;
export const listEventsInputSchema = z.object({
  scope: z.enum(EVENT_SCOPES).catch('upcoming'),
  includeArchived: z
    .preprocess((v) => v === true || v === 'true' || v === '1', z.boolean())
    .catch(false),
  /** Only archived events (the admin's restore list); ignores `scope`. */
  archivedOnly: z
    .preprocess((v) => v === true || v === 'true' || v === '1', z.boolean())
    .catch(false),
  page: z.coerce.number().int().min(1).max(1000).catch(1),
  pageSize: z.coerce.number().int().min(1).max(100).catch(LIMITS.pageSize),
});

const plannedKey = z.preprocess(
  blankToUndefined,
  z.string().trim().refine(isValidKey, 'Choose a key from the list.').optional(),
);

export const addSetlistItemInputSchema = z
  .object({
    eventId: idSchema,
    songId: idSchema.optional(),
    newSong: createSongInputSchema.optional(),
    plannedKey,
    planNotes: optionalText(2000),
    /** 1-based; appended at the end when omitted. */
    position: z.coerce.number().int().min(1).max(500).optional(),
  })
  .refine((v) => Boolean(v.songId) !== Boolean(v.newSong), {
    message: 'Choose an existing song or enter a new one.',
    path: ['songId'],
  });

export const updateSetlistItemInputSchema = z.object({
  id: idSchema,
  plannedKey,
  planNotes: optionalText(2000),
});
export const reorderSetlistInputSchema = z.object({
  eventId: idSchema,
  orderedItemIds: z.array(idSchema).max(500),
});
export const setlistItemIdInputSchema = z.object({ id: idSchema });

export const SETLIST_STATUSES = ['planned', 'played', 'skipped'] as const;
export const recordPerformanceInputSchema = z.object({
  id: idSchema,
  status: z.enum(SETLIST_STATUSES),
  /** Defaults to the planned key when marking played (BR-08.1). */
  actualKey: plannedKey,
  performanceNotes: optionalText(2000),
});

export const addUnplannedPerformanceInputSchema = z
  .object({
    eventId: idSchema,
    songId: idSchema.optional(),
    newSong: createSongInputSchema.optional(),
    actualKey: plannedKey,
    performanceNotes: optionalText(2000),
  })
  .refine((v) => Boolean(v.songId) !== Boolean(v.newSong), {
    message: 'Choose an existing song or enter a new one.',
    path: ['songId'],
  });

export const VOTE_VALUES = ['interested', 'not_interested'] as const;
export const castVoteInputSchema = z.object({
  setlistItemId: idSchema,
  /** `null` (or "clear" from a form) removes the member's own vote. */
  value: z.preprocess(
    (v) => (v === '' || v === 'clear' || v === undefined ? null : v),
    z.enum(VOTE_VALUES).nullable(),
  ),
});

export type CreateEventInput = z.infer<typeof createEventInputSchema>;
export type UpdateEventInput = z.infer<typeof updateEventInputSchema>;
export type ListEventsInput = z.infer<typeof listEventsInputSchema>;
export type AddSetlistItemInput = z.infer<typeof addSetlistItemInputSchema>;
export type UpdateSetlistItemInput = z.infer<typeof updateSetlistItemInputSchema>;
export type RecordPerformanceInput = z.infer<typeof recordPerformanceInputSchema>;
export type AddUnplannedPerformanceInput = z.infer<typeof addUnplannedPerformanceInputSchema>;
export type SetlistStatus = (typeof SETLIST_STATUSES)[number];
export type VoteValue = (typeof VOTE_VALUES)[number];
