import Link from 'next/link';
import { signOutAction } from '@/features/members/actions';
import { Avatar } from './avatar';
import { Menu, menuItemClass } from './menu';
import { accountLinks } from './nav-items';

/** Top-right account menu (mobile): Members, Profile, Settings (admins), Sign out. */
export function AccountMenu({
  name,
  avatar,
  isAdmin,
}: {
  name: string;
  avatar: string | null;
  isAdmin: boolean;
}) {
  return (
    <Menu
      label={`Account menu for ${name}`}
      triggerClassName="flex size-11 cursor-pointer items-center justify-center rounded-full"
      panelClassName="right-0 top-full mt-1"
      trigger={<Avatar name={name} avatar={avatar} />}
    >
      <p className="truncate px-3 pt-2 pb-1 text-xs text-muted-foreground">{name}</p>
      <ul>
        {accountLinks(isAdmin).map((link) => (
          <li key={link.href}>
            <Link href={link.href} className={menuItemClass}>
              {link.label}
            </Link>
          </li>
        ))}
        <li className="mt-1 border-t border-border pt-1">
          <form action={signOutAction}>
            <button type="submit" className={menuItemClass}>
              Sign out
            </button>
          </form>
        </li>
      </ul>
    </Menu>
  );
}
