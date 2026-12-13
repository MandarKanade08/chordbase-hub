import type { Metadata } from 'next';
import { ActionForm } from '@/components/forms/action-form';
import { PageHeader, Section } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { requireMember } from '@/features/members';
import {
  changePasswordAction,
  signOutAction,
  updateProfileAction,
  updateSignInDetailsAction,
} from '@/features/members/actions';
import { AvatarPicker } from '@/features/members/components/avatar-picker';

export const metadata: Metadata = { title: 'Profile' };
export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const { user, actor } = await requireMember();

  return (
    <div className="space-y-10">
      <PageHeader
        title="Profile"
        description={`${user.loginId} · ${actor.role === 'admin' ? 'Admin' : 'Member'}`}
      />

      <Section title="How the band sees you" id="about">
        <ActionForm
          className="max-w-md"
          action={updateProfileAction}
          submitLabel="Save"
          pendingLabel="Saving…"
          fields={[
            { name: 'name', label: 'Name', defaultValue: user.name, autoComplete: 'name' },
            {
              name: 'instruments',
              label: 'Instruments',
              defaultValue: user.instruments ?? '',
              required: false,
              placeholder: 'Lead guitar, vocals',
              hint: 'What you play or sing. Shown next to your name on the Members page.',
            },
            {
              name: 'bio',
              label: 'About you',
              type: 'textarea',
              defaultValue: user.bio ?? '',
              required: false,
              hint: 'A few lines, up to 500 characters.',
            },
          ]}
        >
          <AvatarPicker name={user.name} current={user.avatar} />
        </ActionForm>
      </Section>

      <Section title="Sign-in details" id="sign-in">
        <ActionForm
          className="max-w-md"
          action={updateSignInDetailsAction}
          submitLabel="Save"
          pendingLabel="Saving…"
          fields={[
            {
              name: 'loginId',
              label: 'Login ID',
              defaultValue: user.loginId,
              autoComplete: 'username',
              hint: 'Letters, numbers, dots, hyphens or underscores. Capital letters do not matter.',
            },
            {
              name: 'email',
              label: 'Email',
              type: 'email',
              defaultValue: user.email ?? '',
              required: false,
              autoComplete: 'email',
              hint: 'You can sign in with either. Nothing is ever sent to this address.',
            },
          ]}
        />
      </Section>

      <Section title="Change password" id="password">
        <ActionForm
          className="max-w-md"
          action={changePasswordAction}
          submitLabel="Change password"
          fields={[
            {
              name: 'currentPassword',
              label: 'Current password',
              type: 'password',
              autoComplete: 'current-password',
            },
            {
              name: 'newPassword',
              label: 'New password',
              type: 'password',
              autoComplete: 'new-password',
              hint: 'At least 10 characters. Your other devices will be signed out.',
            },
          ]}
        />
      </Section>

      <form action={signOutAction} className="border-t border-border pt-6">
        <Button type="submit" variant="outline">
          Sign out
        </Button>
      </form>
    </div>
  );
}
