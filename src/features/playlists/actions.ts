'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getServiceCtx } from '@/features/members';
import { parseForm, toFormState, type FormState } from '@/lib/form-state';
import { logUnexpected } from '@/lib/log';
import { fail, toResult, type ActionResult } from '@/lib/result';
import {
  addPlaylistSong,
  createPlaylist,
  deletePlaylist,
  removePlaylistSong,
  renamePlaylist,
  reorderPlaylist,
  setPlaylistItemNote,
} from './service';
import {
  addPlaylistSongInputSchema,
  createPlaylistInputSchema,
  playlistIdInputSchema,
  playlistItemIdInputSchema,
  renamePlaylistInputSchema,
  reorderPlaylistInputSchema,
  setPlaylistItemNoteInputSchema,
} from './validation';

// Server Actions are public endpoints: parse → context from the session → the service enforces
// that the playlist is the caller's own (ADR-0015, ADR-0024). Expected failures come back as
// values, never as thrown errors.
const onError = logUnexpected('playlists action');

function refresh(playlistId?: string) {
  revalidatePath('/playlists');
  if (playlistId) revalidatePath(`/playlists/${playlistId}`);
}

export async function createPlaylistAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parseForm(createPlaylistInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => createPlaylist(await getServiceCtx(), input.data),
    onError,
  );
  if (result.ok) {
    refresh();
    redirect(`/playlists/${result.data.id}`);
  }
  return toFormState(result);
}

export async function renamePlaylistAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parseForm(renamePlaylistInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => renamePlaylist(await getServiceCtx(), input.data),
    onError,
  );
  if (result.ok) refresh(input.data.id);
  return toFormState(result, () => ({ notice: 'Saved.' }));
}

export async function deletePlaylistAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parseForm(playlistIdInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => deletePlaylist(await getServiceCtx(), input.data),
    onError,
  );
  if (result.ok) {
    refresh(input.data.id);
    redirect('/playlists');
  }
  return toFormState(result);
}

/** "Add" beside a search result on the playlist page, and "Add to playlist" on a song's page. */
export async function addSongToPlaylistAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parseForm(addPlaylistSongInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => addPlaylistSong(await getServiceCtx(), input.data),
    onError,
  );
  if (result.ok) {
    refresh(result.data.playlistId);
    revalidatePath(`/songs/${result.data.songId}`);
  }
  return toFormState(result, (added) => ({
    notice: added.alreadyInPlaylist
      ? `Already in ${added.playlistName}.`
      : `Added to ${added.playlistName}.`,
  }));
}

export async function removePlaylistSongAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parseForm(playlistItemIdInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => removePlaylistSong(await getServiceCtx(), input.data),
    onError,
  );
  // Also after NOT_FOUND: the row is gone already, so the page should stop showing it.
  refresh();
  revalidatePath('/playlists/[id]', 'page');
  return toFormState(result, () => ({ notice: 'Removed.' }));
}

export async function setPlaylistItemNoteAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parseForm(setPlaylistItemNoteInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => setPlaylistItemNote(await getServiceCtx(), input.data),
    onError,
  );
  if (result.ok) refresh(result.data.playlistId);
  // The entry was removed elsewhere in the meantime: stop showing it.
  else revalidatePath('/playlists/[id]', 'page');
  return toFormState(result, () => ({ notice: 'Saved.' }));
}

/** The up and down buttons send the complete new order. */
export async function reorderPlaylistAction(
  input: unknown,
): Promise<ActionResult<{ id: string; position: number }[]>> {
  const parsed = reorderPlaylistInputSchema.safeParse(input);
  if (!parsed.success) return fail('VALIDATION', 'Check the order and try again.');
  const result = await toResult(
    async () => reorderPlaylist(await getServiceCtx(), parsed.data),
    onError,
  );
  // On CONFLICT the caller's view is stale: refresh so it shows the current order.
  refresh(parsed.data.playlistId);
  return result;
}
