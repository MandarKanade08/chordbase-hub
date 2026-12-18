import type { ReactNode } from 'react';
import { ClearTrail } from '@/components/layout/trail';
import { APP } from '@/config/app';

/** Frame for pages shown before sign-in: setup, login, invite and reset links. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-10">
      <ClearTrail />
      <p className="mb-8 text-sm font-semibold tracking-tight">{APP.name}</p>
      {children}
    </main>
  );
}
