import { describe, expect, it } from 'vitest';
import { songsHref } from './url';

describe('songsHref', () => {
  it('returns the bare route when nothing is set', () => {
    expect(songsHref({})).toBe('/songs');
    expect(songsHref({ q: '', status: undefined })).toBe('/songs');
  });

  it('keeps current filters, applies changes and drops empty values', () => {
    expect(songsHref({ q: 'rock', genre: 'pop' }, { genre: 'rock' })).toBe(
      '/songs?q=rock&genre=rock',
    );
    expect(songsHref({ q: 'rock', status: 'ready' }, { status: undefined })).toBe('/songs?q=rock');
    expect(songsHref({ page: '3' }, { page: '4' })).toBe('/songs?page=4');
  });

  it('encodes special characters', () => {
    expect(songsHref({}, { q: 'a&b c' })).toBe('/songs?q=a%26b+c');
  });
});
