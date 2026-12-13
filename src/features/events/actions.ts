'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getServiceCtx } from '@/features/members';
import { parseForm, toFormState, type FormState } from '@/lib/form-state';
import { logUnexpected } from '@/lib/log';
import { fail, toResult, type ActionResult } from '@/lib/result';
import { addUnplannedPerformance, recordPerformance } from './performance';
import { archiveEvent, createEvent, restoreEvent, setEventStatus, updateEvent } from './service';
import {
  addSetlistItem,
  castVote,
  removeSetlistItem,
  reorderSetlist,
  updateSetlistItem,
  type AddedItem,
} from './setlist';
import {
  addSetlistItemInputSchema,
  addUnplannedPerformanceInputSchema,
  recordPerformanceInputSchema,
  castVoteInputSchema,
  createEventInputSchema,
  eventIdInputSchema,
  reorderSetlistInputSchema,
  setEventStatusInputSchema,
  setlistItemIdInputSchema,
  updateEventInputSchema,
  updateSetlistItemInputSchema,
} from './validation';

// Server Actions are public endpoints: parse → context from the session → the service enforces
// the role and the band (ADR-0015). Expected failures come back as values, never as thrown errors.
const onError = logUnexpected('events action');

function refresh(eventId?: string) {
  revalidatePath('/events');
  if (eventId) revalidatePath(`/events/${eventId}`);
}

export async function createEventAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = parseForm(createEventInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => createEvent(await getServiceCtx(), input.data),
    onError,
  );
  if (result.ok) {
    refresh();
    redirect(`/events/${result.data.id}`);
  }
  return toFormState(result);
}

export async function updateEventAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = parseForm(updateEventInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => updateEvent(await getServiceCtx(), input.data),
    onError,
  );
  if (result.ok) refresh(input.data.id);
  return toFormState(result, () => ({ notice: 'Saved.' }));
}

export async function setEventStatusAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parseForm(setEventStatusInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => setEventStatus(await getServiceCtx(), input.data),
    onError,
  );
  if (result.ok) refresh(input.data.id);
  return toFormState(result);
}

async function archiveOrRestore(formData: FormData, archive: boolean): Promise<FormState> {
  const input = parseForm(eventIdInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(async () => {
    const ctx = await getServiceCtx();
    return archive ? archiveEvent(ctx, input.data) : restoreEvent(ctx, input.data);
  }, onError);
  if (result.ok) refresh(input.data.id);
  return toFormState(result, () => ({ notice: archive ? 'Event archived.' : 'Event restored.' }));
}

export async function archiveEventAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return archiveOrRestore(formData, true);
}

export async function restoreEventAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return archiveOrRestore(formData, false);
}

// ---- Setlist -----------------------------------------------------------------------------------

/**
 * Add a song to a setlist. Called from the browser as a plain function (the add-song search panel),
 * so it takes an object and returns an ActionResult. A likely duplicate comes back as `CONFLICT`
 * with `details.matches`, exactly like the Songbook (BR-03.1).
 */
export async function addSongToEventAction(input: unknown): Promise<ActionResult<AddedItem>> {
  const parsed = addSetlistItemInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail('VALIDATION', parsed.error.issues[0]?.message ?? 'Check the song details.');
  }
  const result = await toResult(
    async () => addSetlistItem(await getServiceCtx(), parsed.data),
    onError,
  );
  if (result.ok) {
    refresh(parsed.data.eventId);
    revalidatePath('/songs');
  }
  return result;
}

/** The song page's "Add to event" form: an existing song, appended to an event's setlist. */
export async function addExistingSongToEventAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parseForm(addSetlistItemInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => addSetlistItem(await getServiceCtx(), input.data),
    onError,
  );
  if (result.ok) refresh(input.data.eventId);
  return toFormState(result, (item) => ({
    notice: item.alreadyInSetlist
      ? 'Added again: this song was already in that setlist.'
      : 'Added to the setlist.',
  }));
}

export async function updateSetlistItemAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parseForm(updateSetlistItemInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => updateSetlistItem(await getServiceCtx(), input.data),
    onError,
  );
  if (result.ok) refresh(result.data.eventId);
  return toFormState(result, () => ({ notice: 'Saved.' }));
}

export async function removeSetlistItemAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parseForm(setlistItemIdInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => removeSetlistItem(await getServiceCtx(), input.data),
    onError,
  );
  if (result.ok) refresh();
  if (result.ok) revalidatePath('/events/[id]', 'page');
  return toFormState(result, () => ({ notice: 'Removed.' }));
}

/** Drag-and-drop and the up/down buttons send the complete new order (ADR-0014). */
export async function reorderSetlistAction(
  input: unknown,
): Promise<ActionResult<{ id: string; position: number }[]>> {
  const parsed = reorderSetlistInputSchema.safeParse(input);
  if (!parsed.success) return fail('VALIDATION', 'Check the order and try again.');
  const result = await toResult(
    async () => reorderSetlist(await getServiceCtx(), parsed.data),
    onError,
  );
  // On CONFLICT the caller's view is stale: refresh so it shows the current order.
  refresh(parsed.data.eventId);
  return result;
}

export async function castVoteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = parseForm(castVoteInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(async () => castVote(await getServiceCtx(), input.data), onError);
  if (result.ok) revalidatePath('/events/[id]', 'page');
  return toFormState(result);
}

// ---- Performance (FR-08) -----------------------------------------------------------------------

/** One song's record: the pressed button supplies `status` (Planned / Played / Skipped). */
export async function recordPerformanceAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parseForm(recordPerformanceInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => recordPerformance(await getServiceCtx(), input.data),
    onError,
  );
  if (result.ok) {
    refresh(result.data.eventId);
    revalidatePath('/songs');
    revalidatePath(`/songs/${result.data.songId}`);
  }
  return toFormState(result, (row) => ({
    notice: `Saved as ${row.status}.`,
  }));
}

/** "Add a song that wasn't planned": a plain function call from the add-song panel. */
export async function addUnplannedPerformanceAction(
  input: unknown,
): Promise<ActionResult<AddedItem>> {
  const parsed = addUnplannedPerformanceInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail('VALIDATION', parsed.error.issues[0]?.message ?? 'Check the song details.');
  }
  const result = await toResult(
    async () => addUnplannedPerformance(await getServiceCtx(), parsed.data),
    onError,
  );
  if (result.ok) {
    refresh(parsed.data.eventId);
    revalidatePath('/songs');
  }
  return result;
}
