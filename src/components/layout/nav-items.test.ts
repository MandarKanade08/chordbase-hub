import { describe, expect, it } from 'vitest';
import { ACCOUNT_LINKS, ADD_ACTIONS, NAV_ITEMS, accountLinks, isActive } from './nav-items';

describe('navigation definition (spec 03)', () => {
  it('has exactly Home, Songbook and Events', () => {
    expect(NAV_ITEMS.map((i) => i.label)).toEqual(['Home', 'Songbook', 'Events']);
  });

  it('has no Suggestions or Rehearsal entries (ADR-0016)', () => {
    const all = JSON.stringify([NAV_ITEMS, ADD_ACTIONS]).toLowerCase();
    expect(all).not.toContain('suggest');
    expect(all).not.toContain('rehears');
  });

  it('offers the quick actions: add a song, upload many, create an event', () => {
    expect(ADD_ACTIONS.map((a) => a.href)).toEqual(['/songs/new', '/songs/bulk', '/events/new']);
  });
});

describe('isActive', () => {
  it('matches the route itself and nested routes only', () => {
    expect(isActive('/songs', '/songs')).toBe(true);
    expect(isActive('/songs/new', '/songs')).toBe(true);
    expect(isActive('/songs-archive', '/songs')).toBe(false);
    expect(isActive('/events', '/songs')).toBe(false);
  });
});

describe('account links (spec 03)', () => {
  it('offers Playlists, Members and Profile outside the primary navigation', () => {
    expect(ACCOUNT_LINKS.map((l) => l.href)).toEqual([
      '/playlists',
      '/members',
      '/profile',
      '/help',
    ]);
    expect(NAV_ITEMS.map((i) => i.href)).not.toContain('/members');
    // A member's playlists are personal (FR-19): not part of the band's three destinations.
    expect(NAV_ITEMS.map((i) => i.href)).not.toContain('/playlists');
  });
});

describe('admin links', () => {
  it('shows Activity and Settings to admins only', () => {
    expect(accountLinks(true).map((l) => l.label)).toEqual([
      'Playlists',
      'Members',
      'Profile',
      'Help',
      'Activity',
      'Settings',
    ]);
    expect(accountLinks(false)).toEqual(ACCOUNT_LINKS);
  });
});
