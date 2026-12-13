import { describe, expect, it } from 'vitest';
import { isPublicPath, safeNextPath } from './paths';

describe('isPublicPath', () => {
  it('allows sign-in, setup, link landing pages, the help page and the health check', () => {
    for (const p of [
      '/login',
      '/setup',
      '/no-access',
      '/help',
      '/api/health',
      '/join/abc',
      '/reset/abc',
    ]) {
      expect(isPublicPath(p)).toBe(true);
    }
  });

  it('protects everything else, including look-alikes', () => {
    for (const p of [
      '/',
      '/home',
      '/songs',
      '/members',
      '/join',
      '/loginx',
      '/api/other',
      '/help/admin',
      '/helpx',
    ]) {
      expect(isPublicPath(p)).toBe(false);
    }
  });
});

describe('safeNextPath', () => {
  it('keeps same-site relative paths, including query strings', () => {
    expect(safeNextPath('/events/123?tab=setlist')).toBe('/events/123?tab=setlist');
  });

  it('falls back for empty, absolute, protocol-relative and malformed values', () => {
    for (const bad of [
      undefined,
      null,
      '',
      'events',
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      '/ok\nSet-Cookie: x=1',
    ]) {
      expect(safeNextPath(bad)).toBe('/home');
    }
    expect(safeNextPath('x', '/songs')).toBe('/songs');
  });
});
