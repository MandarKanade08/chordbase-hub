'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getEnv, isHostedDeployment } from '@/config/env';
import { getAuth } from '@/lib/auth/server';
import { safeNextPath } from '@/lib/auth/paths';
import { getDb } from '@/lib/db';
import {
  formDataToObject,
  parseForm,
  toFormState,
  validationState,
  type FormState,
} from '@/lib/form-state';
import { logUnexpected as logUnexpectedFor } from '@/lib/log';
import { toResult, type ActionResult } from '@/lib/result';
import {
  changePassword,
  checkSignIn,
  clearSignInThrottle,
  createInvite,
  createResetLink,
  redeemReset,
  revokeLink,
  acceptInvite,
  setActive,
  setRole,
  setupBand,
  updateBandSettings,
  updateProfile,
  updateSignInDetails,
} from './service';
import { getClientKey, getCurrentUser, getServiceCtx } from './session';
import {
  acceptInviteInputSchema,
  changePasswordInputSchema,
  createInviteInputSchema,
  invitationIdInputSchema,
  memberIdInputSchema,
  resetPasswordInputSchema,
  updateBandSettingsInputSchema,
  setActiveInputSchema,
  setRoleInputSchema,
  setupInputSchema,
  signInInputSchema,
  updateProfileInputSchema,
  updateSignInDetailsInputSchema,
} from './validation';

// Server Actions are public HTTP endpoints. Each one: parse input → build the service context from
// the *session* → call the service, which enforces the role (ADR-0005, NFR-07). Expected failures
// come back as form state; unexpected ones are logged without personal data.

const logUnexpected = logUnexpectedFor('members action');

const parse = parseForm;

const GENERIC_SIGN_IN_ERROR = 'Invalid login ID, email or password.';

/**
 * Sign in with credentials the service layer has already vetted. `signInEmail` is the address
 * the auth library knows the account by; the service returns it (a member may have typed a login
 * ID, or have no email at all: ADR-0020). Returns false on any failure.
 */
async function startSession(signInEmail: string, password: string): Promise<boolean> {
  try {
    const auth = await getAuth();
    await auth.api.signInEmail({
      body: { email: signInEmail, password },
      headers: await headers(),
    });
    return true;
  } catch {
    return false;
  }
}

function linkFor(path: string, token: string): string {
  return `${getEnv().APP_URL.replace(/\/$/, '')}${path}/${token}`;
}

// ---- Setup and sign-in -----------------------------------------------------------------------

export async function setupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = parse(setupInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () =>
      setupBand(await getServiceCtx(), input.data, {
        setupToken: getEnv().SETUP_TOKEN,
        tokenRequired: isHostedDeployment(getEnv()),
      }),
    logUnexpected,
  );
  if (!result.ok) return toFormState(result);
  if (!(await startSession(result.data.signInEmail, input.data.password))) {
    redirect('/login');
  }
  redirect('/home');
}

export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = parse(signInInputSchema, formData);
  if ('state' in input) return input.state;
  const { identifier, password } = input.data;
  const clientKey = await getClientKey();

  const pre = await toResult(
    async () => checkSignIn(await getServiceCtx(), { identifier, clientKey }),
    logUnexpected,
  );
  // The same shape of answer whether the account is unknown, deactivated or the password is
  // wrong, down to the keys of the object: nothing tells them apart (AC-01.3).
  if (!pre.ok) return { error: pre.error.message };
  if (!(await startSession(pre.data.signInEmail, password))) {
    return { error: GENERIC_SIGN_IN_ERROR };
  }

  await clearSignInThrottle(await getDb(), pre.data.throttleKey);
  const next = formData.get('next');
  redirect(safeNextPath(typeof next === 'string' ? next : null));
}

export async function signOutAction(): Promise<void> {
  const auth = await getAuth();
  await auth.api.signOut({ headers: await headers() });
  redirect('/login');
}

// ---- Links: redeem (public) ------------------------------------------------------------------

export async function acceptInviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = parse(acceptInviteInputSchema, formData);
  if ('state' in input) return input.state;
  const clientKey = await getClientKey();
  const result = await toResult(
    async () => acceptInvite(await getServiceCtx(), { ...input.data, clientKey }),
    logUnexpected,
  );
  if (!result.ok) return toFormState(result);
  if (!(await startSession(result.data.signInEmail, input.data.password))) redirect('/login');
  redirect('/home');
}

export async function redeemResetAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = parse(resetPasswordInputSchema, formData);
  if ('state' in input) return input.state;
  const clientKey = await getClientKey();
  const result = await toResult(
    async () => redeemReset(await getServiceCtx(), { ...input.data, clientKey }),
    logUnexpected,
  );
  if (!result.ok) return toFormState(result);
  redirect('/login?reset=1');
}

// ---- Members and links (admin) ---------------------------------------------------------------

async function adminCommand<T>(
  run: (ctx: Awaited<ReturnType<typeof getServiceCtx>>) => Promise<T>,
): Promise<ActionResult<T>> {
  const result = await toResult(async () => run(await getServiceCtx()), logUnexpected);
  if (result.ok) revalidatePath('/members');
  return result;
}

export async function createInviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = parse(createInviteInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await adminCommand((ctx) => createInvite(ctx, input.data));
  return toFormState(result, (data) => ({
    link: linkFor('/join', data.token),
    notice: 'Invite created. Copy the link now: it is shown only once.',
  }));
}

export async function createResetLinkAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parse(memberIdInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await adminCommand((ctx) => createResetLink(ctx, input.data));
  return toFormState(result, (data) => ({
    link: linkFor('/reset', data.token),
    notice: 'Reset link created. Copy it now: it is shown only once.',
  }));
}

export async function revokeLinkAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = parse(invitationIdInputSchema, formData);
  if ('state' in input) return input.state;
  return toFormState(await adminCommand((ctx) => revokeLink(ctx, input.data)), () => ({
    notice: 'Link revoked.',
  }));
}

export async function setRoleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = parse(setRoleInputSchema, formData);
  if ('state' in input) return input.state;
  return toFormState(await adminCommand((ctx) => setRole(ctx, input.data)), () => ({
    notice: 'Role updated.',
  }));
}

export async function setActiveAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = formDataToObject(formData);
  const input = setActiveInputSchema.safeParse({ ...raw, active: raw.active === 'true' });
  if (!input.success) return validationState(input.error);
  return toFormState(await adminCommand((ctx) => setActive(ctx, input.data)), () => ({
    notice: input.data.active ? 'Member reactivated.' : 'Member deactivated.',
  }));
}

// ---- Own profile (member) --------------------------------------------------------------------

export async function updateProfileAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parse(updateProfileInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => updateProfile(await getServiceCtx(), input.data),
    logUnexpected,
  );
  if (result.ok) revalidatePath('/', 'layout');
  return toFormState(result, () => ({ notice: 'Saved.' }));
}

export async function updateSignInDetailsAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parse(updateSignInDetailsInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => updateSignInDetails(await getServiceCtx(), input.data),
    logUnexpected,
  );
  if (result.ok) revalidatePath('/', 'layout');
  return toFormState(result, () => ({ notice: 'Saved.' }));
}

export async function changePasswordAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parse(changePasswordInputSchema, formData);
  if ('state' in input) return input.state;
  const current = await getCurrentUser();
  const result = await toResult(
    async () =>
      changePassword(await getServiceCtx(), {
        ...input.data,
        keepSessionToken: current?.sessionToken,
      }),
    logUnexpected,
  );
  return toFormState(result, () => ({
    notice: 'Password changed. Your other devices were signed out.',
  }));
}

// ---- Band settings (admin) -------------------------------------------------------------------

export async function updateBandSettingsAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = parse(updateBandSettingsInputSchema, formData);
  if ('state' in input) return input.state;
  const result = await toResult(
    async () => updateBandSettings(await getServiceCtx(), input.data),
    logUnexpected,
  );
  // The band name and time zone appear in the shell and on event pages.
  if (result.ok) revalidatePath('/', 'layout');
  return toFormState(result, () => ({ notice: 'Saved.' }));
}
