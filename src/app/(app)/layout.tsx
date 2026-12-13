import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { getNextEvent } from '@/features/events';
import { getBandProfile, getServiceCtx, requireMember } from '@/features/members';

export const dynamic = 'force-dynamic';

// Every page in this group requires an active band membership (BR-01.6, BR-01.7).
export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user, actor } = await requireMember();
  const ctx = await getServiceCtx();
  // The frame always shows the band's name and a way to the next event (spec 03, global rules).
  const [band, next] = await Promise.all([getBandProfile(ctx.db, actor.bandId), getNextEvent(ctx)]);
  const when = new Intl.DateTimeFormat('en-GB', {
    timeZone: band.timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

  return (
    <AppShell
      bandName={band.name}
      userName={user.name}
      userAvatar={user.avatar}
      isAdmin={actor.role === 'admin'}
      nextEvent={next && { id: next.id, name: next.name, when: when.format(next.startsAt) }}
    >
      {children}
    </AppShell>
  );
}
