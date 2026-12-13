'use server';

import { revalidatePath } from 'next/cache';
import { getEnv } from '@/config/env';
import { getDb } from '@/lib/db';
import { systemClock } from '@/lib/clock';
import { getCurrentUser } from '@/features/members';
import { parseForm, toFormState, type FormState } from '@/lib/form-state';
import { logUnexpected } from '@/lib/log';
import { toResult } from '@/lib/result';
import { setSearchContact, type SettingsCtx } from './service';
import { searchContactInputSchema } from './validation';

async function settingsCtx(): Promise<SettingsCtx> {
  const current = await getCurrentUser();
  return { db: await getDb(), clock: systemClock, actor: current?.actor ?? null, env: getEnv() };
}

export async function saveSearchContactAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parseForm(searchContactInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => setSearchContact(await settingsCtx(), input.data),
    logUnexpected('settings action'),
  );
  if (result.ok) revalidatePath('/settings');
  return toFormState(result, (settings) => ({
    notice: settings.stored ? 'Saved. Online search is ready.' : 'Removed.',
  }));
}
