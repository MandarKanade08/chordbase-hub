'use client';

import { useSyncExternalStore } from 'react';
import { ActionForm, type FieldSpec } from '@/components/forms/action-form';
import { setupAction } from '../actions';

const subscribe = () => () => {};
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/**
 * First-run form. The time zone starts as the browser's own (spec default for Q-3); on the
 * server and until hydration it is UTC. Editable, and validated on the server.
 */
export function SetupForm({ needsCode }: { needsCode: boolean }) {
  const timeZone = useSyncExternalStore(subscribe, browserTimeZone, () => 'UTC');
  const fields: FieldSpec[] = [
    { name: 'bandName', label: 'Band name', autoComplete: 'organization' },
    {
      name: 'timeZone',
      label: 'Time zone',
      hint: 'Filled in from this device. IANA name, for example Europe/Berlin or Asia/Kolkata.',
      defaultValue: timeZone,
    },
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
      label: 'Email (optional)',
      type: 'email',
      autoComplete: 'email',
      required: false,
      hint: 'You can also sign in with it. Nothing is ever sent to it.',
    },
    {
      name: 'password',
      label: 'Password',
      type: 'password',
      autoComplete: 'new-password',
      hint: 'At least 10 characters.',
    },
    ...(needsCode
      ? [
          {
            name: 'setupToken',
            label: 'Setup code',
            type: 'password' as const,
            hint: 'The SETUP_TOKEN value from your environment.',
          },
        ]
      : []),
  ];
  return (
    <ActionForm
      // Remount when the detected zone arrives, so the field shows it.
      key={timeZone}
      action={setupAction}
      submitLabel="Create band"
      pendingLabel="Creating…"
      fields={fields}
    />
  );
}
