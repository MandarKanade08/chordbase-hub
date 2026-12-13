import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getEnv, isHostedDeployment } from '@/config/env';
import { getDb } from '@/lib/db';
import { isSetupOpen } from '@/features/members';
import { SetupForm } from '@/features/members/components/setup-form';

export const metadata: Metadata = { title: 'Set up' };
export const dynamic = 'force-dynamic';

/** First run only: creates the band and its first admin. 404 as soon as any user exists (AC-01.2). */
export default async function SetupPage() {
  if (!(await isSetupOpen(await getDb()))) notFound();
  const env = getEnv();
  const needsCode = Boolean(env.SETUP_TOKEN);
  // On a public address anyone could claim the band before its owner does, so a hosted
  // deployment needs a setup code first (BR-01.1).
  if (isHostedDeployment(env) && !needsCode) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">Setup is locked</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This site has no setup code yet. Whoever runs it: set <code>SETUP_TOKEN</code> on the
          server, redeploy, and open this page again.
        </p>
      </>
    );
  }

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Set up your band</h1>
      <p className="mt-1.5 mb-6 text-sm text-muted-foreground">
        Create the band and your admin account. You can invite the others afterwards.
      </p>
      <SetupForm needsCode={needsCode} />
    </>
  );
}
