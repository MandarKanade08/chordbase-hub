'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getServiceCtx } from '@/features/members';
import { parseForm, toFormState, type FormState } from '@/lib/form-state';
import { logUnexpected } from '@/lib/log';
import { fail, ok, toResult, type ActionResult } from '@/lib/result';
import { getEnv } from '@/config/env';
import { resolveProvider } from '@/lib/metadata/resolve';
import { searchSongMetadata, type OnlineSearchResult } from './online-search';
import { checkImport, importSongs, type ImportResult, type ImportVerdict } from './import';
import { saveSongSheet } from './sheet';
import {
  addStarterSongbook,
  archiveSong,
  createSong,
  listSongs,
  restoreSong,
  setSongLink,
  updateSong,
  type DuplicateMatch,
} from './service';
import {
  checkImportInputSchema,
  createSongInputSchema,
  importSongsInputSchema,
  listSongsInputSchema,
  onlineSearchInputSchema,
  songbookSearchInputSchema,
  saveSongSheetInputSchema,
  setSongLinkInputSchema,
  songIdInputSchema,
  updateSongInputSchema,
} from './validation';

// Server Actions are public endpoints: parse → context from the session → service enforces the role.
const onError = logUnexpected('songs action');

export async function createSongAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = parseForm(createSongInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(async () => createSong(await getServiceCtx(), input.data), onError);
  if (result.ok) {
    revalidatePath('/songs');
    redirect(`/songs/${result.data.id}`);
  }
  const matches = (result.error.details as { matches?: DuplicateMatch[] } | undefined)?.matches;
  if (result.error.code === 'CONFLICT' && matches) {
    return { error: result.error.message, duplicates: matches };
  }
  return toFormState(result);
}

export async function updateSongAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = parseForm(updateSongInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(async () => updateSong(await getServiceCtx(), input.data), onError);
  if (result.ok) {
    revalidatePath('/songs');
    revalidatePath(`/songs/${input.data.id}`);
  }
  return toFormState(result, () => ({ notice: 'Saved.' }));
}

/** Save one link (chords or lyrics) from the song page; the form's `field` says which. */
export async function setSongLinkAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = parseForm(setSongLinkInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => setSongLink(await getServiceCtx(), input.data),
    onError,
  );
  if (result.ok) {
    revalidatePath('/songs');
    revalidatePath(`/songs/${input.data.id}`);
  }
  return toFormState(result, () => ({ notice: 'Saved.' }));
}

/**
 * Save the chord sheet from the editor (FR-18). On success the member lands on the play view, or
 * back on the song when the sheet was emptied (which removes it).
 */
export async function saveSongSheetAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parseForm(saveSongSheetInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => saveSongSheet(await getServiceCtx(), input.data),
    onError,
  );
  if (!result.ok) return toFormState(result);
  revalidatePath(`/songs/${input.data.songId}`);
  redirect(result.data.saved ? `/songs/${input.data.songId}/sheet` : `/songs/${input.data.songId}`);
}

/** Admin, from Settings: add the starter songbook to the band (BR-03.12). */
export async function addStarterSongbookAction(): Promise<FormState> {
  const result = await toResult(async () => addStarterSongbook(await getServiceCtx()), onError);
  if (result.ok) {
    revalidatePath('/songs');
    revalidatePath('/home');
    revalidatePath('/settings');
  }
  return toFormState(result, ({ added, skipped }) => ({
    notice:
      added === 0
        ? 'Nothing to add: your Songbook already has every song of the list.'
        : `Added ${added} song${added === 1 ? '' : 's'}.${skipped > 0 ? ` ${skipped} were already in your Songbook.` : ''}`,
  }));
}

async function archiveOrRestore(formData: FormData, archive: boolean): Promise<FormState> {
  const input = parseForm(songIdInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(async () => {
    const ctx = await getServiceCtx();
    return archive ? archiveSong(ctx, input.data) : restoreSong(ctx, input.data);
  }, onError);
  if (result.ok) {
    revalidatePath('/songs');
    revalidatePath(`/songs/${input.data.id}`);
  }
  return toFormState(result, () => ({ notice: archive ? 'Song archived.' : 'Song restored.' }));
}

export async function archiveSongAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return archiveOrRestore(formData, true);
}

export async function restoreSongAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return archiveOrRestore(formData, false);
}

// ---- Search for the add-song screen (FR-14) ----------------------------------------------------
// Called from the browser as plain async functions; they return an ActionResult and never throw.

export interface SongbookHit {
  id: string;
  title: string;
  artist: string | null;
  archived: boolean;
}

export async function searchSongbookAction(q: string): Promise<ActionResult<SongbookHit[]>> {
  const parsed = songbookSearchInputSchema.safeParse({ q });
  if (!parsed.success) return ok([]);
  return toResult(async () => {
    const list = await listSongs(
      await getServiceCtx(),
      listSongsInputSchema.parse({ q: parsed.data.q, includeArchived: 'true', pageSize: 5 }),
    );
    return list.items.map((s) => ({
      id: s.id,
      title: s.title,
      artist: s.artist,
      archived: s.archived,
    }));
  }, onError);
}

export async function searchOnlineAction(q: string): Promise<ActionResult<OnlineSearchResult>> {
  const parsed = onlineSearchInputSchema.safeParse({ q });
  if (!parsed.success) {
    return fail('VALIDATION', parsed.error.issues[0]?.message ?? 'Check your search.');
  }
  return toResult(async () => {
    const ctx = await getServiceCtx();
    const env = getEnv();
    return searchSongMetadata(
      {
        ...ctx,
        resolveProvider: () => resolveProvider(ctx.db, env),
        onProviderError: logUnexpected('online song search'),
      },
      parsed.data,
    );
  }, onError);
}

// ---- Bulk upload (FR-20) -----------------------------------------------------------------------
// Called from the review screen. The argument is whatever the browser sent: `unknown` until parsed.

export async function checkImportAction(input: unknown): Promise<ActionResult<ImportVerdict[]>> {
  const parsed = checkImportInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail('VALIDATION', parsed.error.issues[0]?.message ?? 'Check your list.');
  }
  return toResult(async () => checkImport(await getServiceCtx(), parsed.data), onError);
}

export async function importSongsAction(input: unknown): Promise<ActionResult<ImportResult>> {
  const parsed = importSongsInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail('VALIDATION', parsed.error.issues[0]?.message ?? 'Check your list.');
  }
  const result = await toResult(
    async () => importSongs(await getServiceCtx(), parsed.data),
    onError,
  );
  if (result.ok && result.data.added.length > 0) {
    revalidatePath('/songs');
    revalidatePath('/home');
  }
  return result;
}
