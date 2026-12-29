import { CalendarPlus, ListPlus, Music, Plus } from 'lucide-react';
import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Menu, menuItemClass } from './menu';
import { ADD_ACTIONS } from './nav-items';

const ICONS = {
  '/songs/new': Music,
  '/songs/bulk': ListPlus,
  '/events/new': CalendarPlus,
} as const;

/**
 * The global "+" quick actions (spec 03).
 * `bar`: round button docked at the end of the bottom bar (mobile), where it never covers the
 * controls at the right edge of list rows. `inline`: "New" button in the header (desktop).
 */
export function AddMenu({ variant }: { variant: 'bar' | 'inline' }) {
  return (
    <Menu
      label="Add"
      className={cn(variant === 'bar' ? 'px-3 md:hidden' : 'hidden md:block')}
      triggerClassName={cn(
        variant === 'bar'
          ? 'flex size-11 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground'
          : buttonVariants({ variant: 'primary', size: 'sm' }),
      )}
      panelClassName={variant === 'bar' ? 'right-2 bottom-full mb-3' : 'right-0 top-full mt-2'}
      trigger={
        <>
          <Plus aria-hidden className={variant === 'bar' ? 'size-5' : 'size-4'} />
          {variant === 'inline' && <span>New</span>}
        </>
      }
    >
      <ul>
        {ADD_ACTIONS.map((action) => {
          const Icon = ICONS[action.href];
          return (
            <li key={action.href}>
              <Link href={action.href} className={menuItemClass}>
                <Icon aria-hidden className="size-4 text-muted-foreground" />
                {action.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </Menu>
  );
}
