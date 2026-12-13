import Link from 'next/link';
import type { ReactNode } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * Every list screen has an empty state that names the next action (X-8).
 * `compact` is for a section inside a page; the default is for a whole empty screen.
 */
export function EmptyState({
  title,
  children,
  action,
  compact = false,
}: {
  title: string;
  children?: ReactNode;
  /** `reload` loads the page afresh instead of navigating in place (resets client-side fields). */
  action?: { href: string; label: string; reload?: boolean };
  compact?: boolean;
}) {
  const actionClass = cn(
    buttonVariants({ variant: compact ? 'outline' : 'primary', size: 'sm' }),
    !compact && 'mt-5',
  );
  return (
    <div
      className={cn(
        'rounded-xl border border-dashed border-border',
        compact
          ? 'flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3'
          : 'px-6 py-12 text-center',
      )}
    >
      <div>
        <p className="text-sm font-medium">{title}</p>
        {children && <p className="mt-0.5 text-sm text-muted-foreground">{children}</p>}
      </div>
      {action &&
        (action.reload ? (
          <a href={action.href} className={actionClass}>
            {action.label}
          </a>
        ) : (
          <Link href={action.href} className={actionClass}>
            {action.label}
          </Link>
        ))}
    </div>
  );
}
