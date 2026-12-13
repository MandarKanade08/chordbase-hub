'use client';

import { CalendarDays, Home, Music } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { NAV_ITEMS, isActive } from './nav-items';

const ICONS = { home: Home, music: Music, calendar: CalendarDays } as const;

/** Sidebar on desktop, bottom bar on mobile (same links, different layout). */
export function NavLinks({ variant }: { variant: 'sidebar' | 'bottom' }) {
  const pathname = usePathname();
  return (
    <ul className={cn(variant === 'sidebar' ? 'flex flex-col gap-0.5' : 'grid grid-cols-3')}>
      {NAV_ITEMS.map((item) => {
        const Icon = ICONS[item.icon];
        const active = isActive(pathname, item.href);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex items-center transition-colors',
                variant === 'sidebar' && 'min-h-10 gap-3 rounded-lg px-3 text-sm',
                variant === 'bottom' && 'min-h-14 flex-col justify-center gap-1 text-[0.6875rem]',
                active
                  ? 'font-medium text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
                variant === 'sidebar' && (active ? 'bg-muted' : 'hover:bg-muted'),
              )}
            >
              <Icon aria-hidden className="size-5" strokeWidth={active ? 2.25 : 1.75} />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
