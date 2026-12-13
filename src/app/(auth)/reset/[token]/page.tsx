import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/forms/action-form';
import { getClientKey, getServiceCtx, previewLink } from '@/features/members';
import { redeemResetAction } from '@/features/members/actions';
import { toResult } from '@/lib/result';

export const metadata: Metadata = {
  title: 'Reset password',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const preview = await toResult(async () =>
    previewLink(await getServiceCtx(), { token, clientKey: await getClientKey() }),
  );

  if (!preview.ok || preview.data.kind !== 'password_reset') {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">This reset link can’t be used</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {preview.ok ? 'This link is not a password reset.' : preview.error.message} Ask your band
          admin for a new one.
        </p>
        <Link
          href="/login"
          className="mt-6 inline-block text-sm font-medium underline underline-offset-4"
        >
          Go to sign in
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">New password</h1>
      <p className="mt-1.5 mb-6 text-sm text-muted-foreground">
        {preview.data.memberName
          ? `Choose a new password for ${preview.data.memberName}.`
          : 'Choose a new password.'}{' '}
        You will be signed out everywhere.
        {preview.data.memberLoginId && (
          <>
            {' '}
            Your login ID is{' '}
            <strong className="text-foreground">{preview.data.memberLoginId}</strong>.
          </>
        )}
      </p>
      <ActionForm
        action={redeemResetAction}
        submitLabel="Save password"
        pendingLabel="Saving…"
        hidden={{ token }}
        fields={[
          {
            name: 'password',
            label: 'New password',
            type: 'password',
            autoComplete: 'new-password',
            hint: 'At least 10 characters.',
          },
        ]}
      />
    </>
  );
}
