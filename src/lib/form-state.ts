import { z } from 'zod';
import type { ActionError, ActionResult } from './result';

/** What a form shows after a Server Action ran (serialisable, safe to send to the browser). */
export interface FormState {
  error?: string;
  fieldErrors?: Record<string, string[]>;
  /** Positive feedback, e.g. "Saved". */
  notice?: string;
  /** A one-time secret link to copy (invites, resets). Shown once, never stored. */
  link?: string;
  /** Likely duplicates found when adding a song (BR-03.1): the form offers "use existing" or "add anyway". */
  duplicates?: { id: string; title: string; artist: string | null; archived: boolean }[];
}

export const INITIAL_FORM_STATE: FormState = {};

export function errorState(error: ActionError): FormState {
  return { error: error.message, fieldErrors: error.fieldErrors };
}

/** Map a result to what a form displays. `onOk` adds notice/link text for a success. */
export function toFormState<T>(
  result: ActionResult<T>,
  onOk: (data: T) => FormState = () => ({}),
): FormState {
  return result.ok ? onOk(result.data) : errorState(result.error);
}

/** Zod issues → field errors; the first one is also the form-level message. */
export function validationState(error: z.ZodError): FormState {
  const { fieldErrors, formErrors } = z.flattenError(error);
  const first =
    (Object.values(fieldErrors) as string[][]).flat()[0] ??
    formErrors[0] ??
    'Please check the form.';
  return { error: first, fieldErrors: fieldErrors as Record<string, string[]> };
}

/** Parse a submitted form with a zod schema: the data, or a ready-to-show form state. */
export function parseForm<T>(
  schema: z.ZodType<T>,
  formData: FormData,
): { data: T } | { state: FormState } {
  const parsed = schema.safeParse(formDataToObject(formData));
  return parsed.success ? { data: parsed.data } : { state: validationState(parsed.error) };
}

/** FormData → plain object of strings (files and repeated keys are not used by our forms). */
export function formDataToObject(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    // PostgreSQL text cannot hold a NUL character; dropped here, it never reaches a query.
    if (typeof value === 'string') out[key] = value.replaceAll('\u0000', '');
  }
  return out;
}
