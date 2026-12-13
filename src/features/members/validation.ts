import { z } from 'zod';
import { AVATAR_KEYS } from '@/lib/avatars';
import {
  LOGIN_ID_MAX,
  LOGIN_ID_MIN,
  LOGIN_ID_PATTERN,
  isPlaceholderEmail,
} from '@/lib/auth/login-id';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@/lib/auth/password';
import { blankToUndefined, optionalText } from '@/lib/zod-helpers';

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(
    z
      .email('Enter a valid email address.')
      .max(254)
      // The address that marks "no email" inside the auth tables is never a real one (ADR-0020).
      .refine((value) => !isPlaceholderEmail(value), 'Enter a valid email address.'),
  );

/** Email is optional (ADR-0020): a blank field means "none". */
export const optionalEmailSchema = z.preprocess(blankToUndefined, emailSchema.optional());

/** What a member signs in with, e.g. `john.doe`. Case does not matter: it is stored in lower case. */
export const loginIdSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(
    z
      .string()
      .min(LOGIN_ID_MIN, `Use at least ${LOGIN_ID_MIN} characters.`)
      .max(LOGIN_ID_MAX, `Use at most ${LOGIN_ID_MAX} characters.`)
      .regex(
        LOGIN_ID_PATTERN,
        'Use letters, numbers, dots, hyphens or underscores, starting and ending with a letter or number.',
      ),
  );

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`)
  .max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters.`);

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a name.')
  .max(80, 'Use at most 80 characters.');

export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const timeZoneSchema = z
  .string()
  .trim()
  .refine(isValidTimeZone, 'Choose a valid time zone, for example Europe/Berlin.');

/** Opaque link token as it appears in the URL. */
export const tokenSchema = z.string().trim().min(20).max(200);

export const setupInputSchema = z.object({
  bandName: z.string().trim().min(1, 'Enter a band name.').max(80),
  timeZone: timeZoneSchema,
  name: displayNameSchema,
  loginId: loginIdSchema,
  email: optionalEmailSchema,
  password: passwordSchema,
  setupToken: z.string().max(200).optional(),
});

export const signInInputSchema = z.object({
  /** A login ID or an email address; which one is decided by the "@". */
  identifier: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.string().min(1, 'Enter your login ID or email.').max(254)),
  password: z.string().min(1, 'Enter your password.').max(PASSWORD_MAX_LENGTH),
});

export const createInviteInputSchema = z.object({
  /** Optional: if given, the invitee must register with this address (BR-02.3). */
  email: optionalEmailSchema,
});

export const acceptInviteInputSchema = z.object({
  token: tokenSchema,
  name: displayNameSchema,
  loginId: loginIdSchema,
  email: optionalEmailSchema,
  password: passwordSchema,
});

export const resetPasswordInputSchema = z.object({
  token: tokenSchema,
  password: passwordSchema,
});

export const changePasswordInputSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.').max(PASSWORD_MAX_LENGTH),
  newPassword: passwordSchema,
});

/** How a member appears to the band. Blank optional fields clear the stored value. */
export const updateProfileInputSchema = z.object({
  name: displayNameSchema,
  /** Key of a built-in picture; blank = initials. */
  avatar: z.preprocess(
    blankToUndefined,
    z
      .string()
      .refine((key) => AVATAR_KEYS.includes(key), 'Choose one of the pictures.')
      .optional(),
  ),
  instruments: optionalText(80),
  bio: optionalText(500),
});

/** What a member signs in with. */
export const updateSignInDetailsInputSchema = z.object({
  loginId: loginIdSchema,
  email: optionalEmailSchema,
});

export const updateBandSettingsInputSchema = z.object({
  name: z.string().trim().min(1, 'Enter a band name.').max(80),
  timeZone: timeZoneSchema,
  memberLimit: z.coerce
    .number({ message: 'Enter a number from 1 to 20.' })
    .int('Enter a whole number.')
    .min(1, 'The limit is at least 1.')
    .max(20, 'The limit is at most 20.'),
});

export const memberIdInputSchema = z.object({ userId: z.string().min(1).max(100) });
export const setRoleInputSchema = memberIdInputSchema.extend({ role: z.enum(['admin', 'member']) });
export const setActiveInputSchema = memberIdInputSchema.extend({ active: z.boolean() });
export const invitationIdInputSchema = z.object({ id: z.string().uuid() });

export type UpdateBandSettingsInput = z.infer<typeof updateBandSettingsInputSchema>;
export type SetupInput = z.infer<typeof setupInputSchema>;
export type AcceptInviteInput = z.infer<typeof acceptInviteInputSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordInputSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordInputSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileInputSchema>;
export type UpdateSignInDetailsInput = z.infer<typeof updateSignInDetailsInputSchema>;
