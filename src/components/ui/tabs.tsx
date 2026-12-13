import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface TabItem {
  href: string;
  label: string;
  active: boolean;
}

/**
 * Link tabs with an underline for the current one. Each tab is a real link, so the choice lives
 * in the URL and works without client JavaScript. `aside` sits at the right end of the bar.
 */
export function Tabs({
  label,
  items,
  aside,
}: {
  label: string;
  items: TabItem[];
  aside?: ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-3 border-b border-border">
      <nav aria-label={label} className="-mb-px flex gap-5 overflow-x-auto">
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={item.active ? 'true' : undefined}
            className={cn(
              'inline-flex min-h-11 items-center border-b-2 text-sm whitespace-nowrap transition-colors',
              item.active
                ? 'border-foreground font-medium text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      {aside && <div className="pb-2.5 text-sm text-muted-foreground">{aside}</div>}
    </div>
  );
}
