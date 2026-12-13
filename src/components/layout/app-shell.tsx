import Link from 'next/link';
import type { ReactNode } from 'react';
import { APP } from '@/config/app';
import { signOutAction } from '@/features/members/actions';
import { AccountMenu } from './account-menu';
import { AddMenu } from './add-menu';
import { Avatar } from './avatar';
import { accountLinks } from './nav-items';
import { NavLinks } from './nav-links';

const quietLink =
  'flex min-h-9 items-center rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground';

/**
 * Authenticated app frame (spec 03): sidebar and a slim header on desktop; a top bar and a
 * bottom bar with the "+" docked at its end on mobile. The band name is always visible, and so is a way to reach the
 * next event.
 */
export function AppShell({
  children,
  bandName,
  userName,
  userAvatar,
  isAdmin,
  nextEvent,
}: {
  children: ReactNode;
  bandName: string;
  userName: string;
  /** Key of the picture the member chose, if any. */
  userAvatar: string | null;
  isAdmin: boolean;
  /** The soonest upcoming event, already formatted for display. */
  nextEvent: { id: string; name: string; when: string } | null;
}) {
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[14rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2 focus:text-sm"
      >
        Skip to content
      </a>

      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r border-border px-3 py-5 md:flex">
        <Link href="/home" className="block rounded-lg px-3 py-1">
          <span className="block truncate font-semibold tracking-tight">{bandName}</span>
          <span className="block text-xs text-muted-foreground">{APP.name}</span>
        </Link>
        <nav aria-label="Primary">
          <NavLinks variant="sidebar" />
        </nav>
        <nav aria-label="Account" className="mt-auto space-y-0.5">
          {accountLinks(isAdmin).map((link) => (
            <Link key={link.href} href={link.href} className={quietLink}>
              {link.label}
            </Link>
          ))}
          <form action={signOutAction}>
            <button type="submit" className={`${quietLink} w-full cursor-pointer text-left`}>
              Sign out
            </button>
          </form>
          <p className="mt-3 flex items-center gap-2.5 border-t border-border px-3 pt-4 text-sm">
            <Avatar name={userName} avatar={userAvatar} className="size-7" />
            <span className="truncate">{userName}</span>
          </p>
        </nav>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col pb-20 md:pb-0">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-border bg-background/90 py-1 pr-2 pl-4 backdrop-blur md:hidden">
          <p className="truncate font-semibold tracking-tight">{bandName}</p>
          <AccountMenu name={userName} avatar={userAvatar} isAdmin={isAdmin} />
        </header>

        <header className="hidden min-h-16 items-center justify-between gap-4 px-8 md:flex">
          {nextEvent ? (
            <Link
              href={`/events/${nextEvent.id}`}
              className="inline-flex min-h-9 min-w-0 items-center gap-2 rounded-full border border-border px-3.5 text-sm transition-colors hover:bg-muted"
            >
              <span className="text-muted-foreground">Next</span>
              <span className="truncate font-medium">{nextEvent.name}</span>
              <span className="whitespace-nowrap text-muted-foreground">{nextEvent.when}</span>
            </Link>
          ) : (
            <span />
          )}
          <AddMenu variant="inline" />
        </header>

        <main
          id="main"
          className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 md:px-8 md:pt-2 md:pb-16"
        >
          {children}
        </main>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <nav aria-label="Primary" className="min-w-0 flex-1">
          <NavLinks variant="bottom" />
        </nav>
        <AddMenu variant="bar" />
      </div>
    </div>
  );
}
