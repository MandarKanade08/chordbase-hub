import type { Metadata } from 'next';
import { Button } from '@/components/ui/button';
import { signOutAction } from '@/features/members/actions';

export const metadata: Metadata = { title: 'No access' };

/** Signed in, but not an active member of the band (BR-01.7). Shows no band data. */
export default function NoAccessPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">You don’t have access</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        This account is not an active member of the band. Ask the band admin to reactivate you or
        send you an invite.
      </p>
      <form action={signOutAction} className="mt-4">
        <Button type="submit" variant="outline">
          Sign out
        </Button>
      </form>
    </>
  );
}
