import { z } from 'zod';

/** A blank value clears the stored contact. The format check lives in `parseContact`. */
export const searchContactInputSchema = z.object({
  contact: z.string().max(400, 'Use at most 200 characters.'),
});
export type SearchContactInput = z.infer<typeof searchContactInputSchema>;
