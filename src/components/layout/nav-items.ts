/** Primary navigation (spec 03): three items on every viewport. */
export const NAV_ITEMS = [
  { href: '/home', label: 'Home', icon: 'home' },
  { href: '/songs', label: 'Songbook', icon: 'music' },
  { href: '/events', label: 'Events', icon: 'calendar' },
] as const;

/** Quick actions behind the "+" button (spec 03). */
export const ADD_ACTIONS = [
  { href: '/songs/new', label: 'Add a song' },
  { href: '/songs/bulk', label: 'Upload many songs' },
  { href: '/events/new', label: 'Create an event' },
] as const;

export type NavItem = (typeof NAV_ITEMS)[number];

/** A nav item is active for its own route and any nested route. */
export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Secondary destinations: desktop sidebar, and the account menu on mobile (spec 03). */
export const ACCOUNT_LINKS = [
  // The member's own playlists (FR-19): personal, so beside Profile and not in the band's navigation.
  { href: '/playlists', label: 'Playlists' },
  { href: '/members', label: 'Members' },
  { href: '/profile', label: 'Profile' },
  { href: '/help', label: 'Help' },
] as const;

/** Only admins see these (the pages and services enforce it too). */
export const ADMIN_LINKS = [
  // The activity log (FR-13): who changed what. For whoever looks after the band.
  { href: '/activity', label: 'Activity' },
  { href: '/settings', label: 'Settings' },
] as const;

export function accountLinks(isAdmin: boolean): readonly { href: string; label: string }[] {
  return isAdmin ? [...ACCOUNT_LINKS, ...ADMIN_LINKS] : ACCOUNT_LINKS;
}
