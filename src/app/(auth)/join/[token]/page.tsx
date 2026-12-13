import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/forms/action-form';
import { getClientKey, getServiceCtx, previewLink } from '@/features/members';
import { acceptInviteAction } from '@/features/members/actions';
import { toResult } from '@/lib/result';

export const metadata: Metadata = {
  title: 'Join',
  // The token is in the URL: keep it out of referrers and search engines.
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const preview = await toResult(async () =>
    previewLink(await getServiceCtx(), { token, clientKey: await getClientKey() }),
  );

  if (!preview.ok || preview.data.kind !== 'invite') {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">This invite can’t be used</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {preview.ok ? 'This link is not an invitation.' : preview.error.message} Ask your band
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

  const { bandName, email } = preview.data;
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Join {bandName}</h1>
      <p className="mt-1.5 mb-6 text-sm text-muted-foreground">
        Choose how you appear to the band and set a password.
      </p>
      <ActionForm
        action={acceptInviteAction}
        submitLabel="Join band"
        pendingLabel="Joining…"
        hidden={{ token }}
        fields={[
          { name: 'name', label: 'Your name', autoComplete: 'name' },
          {
            name: 'loginId',
            label: 'Login ID',
            autoComplete: 'username',
            placeholder: 'john.doe',
            hint: 'What you sign in with. Letters, numbers, dots, hyphens or underscores.',
          },
          {
            name: 'email',
            label: email ? 'Email' : 'Email (optional)',
            type: 'email',
            autoComplete: 'email',
            defaultValue: email ?? undefined,
            required: Boolean(email),
            hint: email
              ? 'This invitation is for this address.'
              : 'You can also sign in with it. Nothing is ever sent to it.',
          },
          {
            name: 'password',
            label: 'Password',
            type: 'password',
            autoComplete: 'new-password',
            hint: 'At least 10 characters.',
          },
        ]}
      />
    </>
  );
}
