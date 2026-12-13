import type { ReactNode } from 'react';
import { requireMember } from '@/features/members';

export const dynamic = 'force-dynamic';

/**
 * Pages meant for playing from (the chord sheet): no sidebar, no bottom bar, nothing but the
 * page. Still members only (BR-01.6, BR-01.7).
 */
export default async function PlayLayout({ children }: { children: ReactNode }) {
  await requireMember();
  return children;
}
