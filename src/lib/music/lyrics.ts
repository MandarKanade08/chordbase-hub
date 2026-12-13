import { searchTitle } from './chords';

/**
 * Where "Find lyrics" sends a member when a song has no lyrics link yet: an ordinary web search,
 * opened in their own browser (BR-03.11). A web search copes with any language, which a single
 * lyrics site does not. The app itself requests nothing.
 */
export const LYRICS_SEARCH = {
  label: 'Google',
  searchUrl: 'https://www.google.com/search',
} as const;

/** A web search for the song's name plus "lyrics". */
export function lyricsSearchUrl(title: string): string {
  const query = new URLSearchParams({ q: `${searchTitle(title)} lyrics` });
  return `${LYRICS_SEARCH.searchUrl}?${query}`;
}
