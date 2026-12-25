import { z } from 'zod';
import { LIMITS } from '@/config/app';

/** What the activity page can be narrowed to. `all` is every kind of change. */
export const ACTIVITY_AREAS = ['all', 'songs', 'events', 'votes', 'members', 'settings'] as const;
export type ActivityArea = (typeof ACTIVITY_AREAS)[number];

/** Parsed leniently from the URL, like the other lists: a bad value falls back to its default. */
export const listActivityInputSchema = z.object({
  area: z.enum(ACTIVITY_AREAS).catch('all'),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
  pageSize: z.coerce.number().int().min(1).max(100).catch(LIMITS.pageSize),
});

export type ListActivityInput = z.infer<typeof listActivityInputSchema>;
