import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/forms/action-form';
import { safeNextPath } from '@/lib/auth/paths';
import { getDb } from '@/lib/db';
import { getCurrentUser, isSetupOpen } from '@/features/members';
import { signInAction } from '@/features/members/actions';

export const metadata: Metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string }>;
}) {
  const { next, reset } = await searchParams;
  const target = safeNextPath(next);
  if ((await getCurrentUser())?.actor) redirect(target);
  const setupOpen = await isSetupOpen(await getDb());

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
      {reset && (
        <p className="mt-2 text-sm text-muted-foreground">
          Your password was changed. Sign in with the new one.
        </p>
      )}
      <ActionForm
        className="mt-6"
        action={signInAction}
        submitLabel="Sign in"
        pendingLabel="Signing in…"
        hidden={{ next: target }}
        fields={[
          {
            name: 'identifier',
            label: 'Login ID or email',
            autoComplete: 'username',
          },
          {
            name: 'password',
            label: 'Password',
            type: 'password',
            autoComplete: 'current-password',
          },
        ]}
      />
      <p className="mt-6 text-sm text-muted-foreground">
        Forgot your password? Ask your band admin for a reset link.{' '}
        <Link href="/help" className="font-medium text-foreground underline underline-offset-4">
          Help
        </Link>
      </p>
      {setupOpen && (
        <p className="mt-2 text-sm">
          First time here?{' '}
          <Link href="/setup" className="font-medium underline underline-offset-4">
            Set up your band
          </Link>
        </p>
      )}
    </>
  );
}
