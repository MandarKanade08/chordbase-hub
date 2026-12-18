import { z } from 'zod';
import { LIMITS } from '@/config/app';
import { optionalText } from '@/lib/zod-helpers';

const idSchema = z.string().uuid();
const name = z
  .string()
  .trim()
  .min(1, 'Enter a name.')
  .max(80, 'Use at most 80 characters.')
  // One line: a name is shown in lists, menus and the top bar of the play view.
  .refine((v) => !/[\r\n]/.test(v), 'Use a single line.');

export const createPlaylistInputSchema = z.object({ name });
export const renamePlaylistInputSchema = z.object({ id: idSchema, name });
export const playlistIdInputSchema = z.object({ id: idSchema });
export const listPlaylistsInputSchema = z.object({
  /** When given, every playlist says whether it holds this song. */
  songId: idSchema.optional(),
});
export const addPlaylistSongInputSchema = z.object({ playlistId: idSchema, songId: idSchema });
export const playlistItemIdInputSchema = z.object({ id: idSchema });
export const setPlaylistItemNoteInputSchema = z.object({
  id: idSchema,
  /** Blank clears the note. */
  note: optionalText(200),
});
export const reorderPlaylistInputSchema = z.object({
  playlistId: idSchema,
  orderedItemIds: z.array(idSchema).max(LIMITS.maxPlaylistSongs),
});

export type CreatePlaylistInput = z.infer<typeof createPlaylistInputSchema>;
export type RenamePlaylistInput = z.infer<typeof renamePlaylistInputSchema>;
export type ListPlaylistsInput = z.infer<typeof listPlaylistsInputSchema>;
export type AddPlaylistSongInput = z.infer<typeof addPlaylistSongInputSchema>;
export type SetPlaylistItemNoteInput = z.infer<typeof setPlaylistItemNoteInputSchema>;
export type ReorderPlaylistInput = z.infer<typeof reorderPlaylistInputSchema>;
