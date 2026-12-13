import { EmptyState } from '@/components/layout/empty-state';

/** A song or event that does not exist (or belongs to another band): stay inside the app frame. */
export default function NotFound() {
  return (
    <EmptyState title="Not found" action={{ href: '/home', label: 'Go to Home' }}>
      This page does not exist, or it was removed.
    </EmptyState>
  );
}
