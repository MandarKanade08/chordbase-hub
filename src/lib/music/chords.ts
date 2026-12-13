/**
 * Where the band looks for chords. The app only builds links that a member chooses to follow in
 * their own browser, and reads what a pasted link itself says: it never fetches or copies
 * anything from the site (ADR-0009: chord links stay user-supplied, no scraping). Change the site
 * here.
 */
export const CHORD_SEARCH = {
  label: 'Ultimate Guitar',
  searchUrl: 'https://www.ultimate-guitar.com/search.php',
  /** The site's own filter value for "Chords" (as opposed to tabs, bass, video…). */
  chordsType: '300',
  /** Hosts whose links `parseChordLink` understands. */
  hosts: ['tabs.ultimate-guitar.com', 'www.ultimate-guitar.com', 'ultimate-guitar.com'],
} as const;

/**
 * The title as someone would type it into a search box: without notes in brackets such as
 * "(Live)" or "[Remastered 2011]", which the chord site does not have in its titles.
 */
export function searchTitle(title: string): string {
  const plain = title
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain || title.trim();
}

/**
 * The first-named artist of a credit: "Pritam, Arijit Singh & Amitabh Bhattacharya" -> "Pritam",
 * "Lady Gaga feat. Bradley Cooper" -> "Lady Gaga". A full credit in the search pulls in other
 * songs by any of the people named (BR-03.9), so only one name is ever added.
 */
export function primaryArtist(artist: string | null | undefined): string | null {
  const first = (artist ?? '').split(/\s*[,;&]\s*|\s+(?:feat\.?|ft\.?|featuring|x)\s+/i)[0]?.trim();
  return first || null;
}

function searchUrl(value: string): string {
  const query = new URLSearchParams({
    search_type: 'title',
    value,
    type: CHORD_SEARCH.chordsType,
  });
  return `${CHORD_SEARCH.searchUrl}?${query}`;
}

/**
 * A search for this song's chords by its name alone (BR-03.9). The name alone is the reliable
 * query: the site often files a song under a different artist than the Songbook does (a film's
 * soundtrack, one of several singers), and then a search that includes the artist finds nothing
 * or the wrong song.
 */
export function chordSearchUrl(title: string): string {
  return searchUrl(searchTitle(title));
}

/**
 * The same search narrowed by the first-named artist, for titles that many songs share
 * ("Shallow", "Hello"). `null` when the song has no artist.
 */
export function chordSearchWithArtistUrl(
  title: string,
  artist: string | null | undefined,
): string | null {
  const name = primaryArtist(artist);
  return name ? searchUrl(`${searchTitle(title)} ${name}`) : null;
}

// What follows the song's name in a link, e.g. "hotel-california-chords-46190". Longest first.
const LINK_KINDS = [
  'ukulele-chords',
  'guitar-pro',
  'official',
  'ukulele',
  'chords',
  'drums',
  'power',
  'video',
  'tabs',
  'bass',
  'tab',
  'pro',
];

function words(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export interface ChordLinkInfo {
  /** The link, cleaned of tracking parameters. */
  chordUrl: string;
  title: string;
  /** `null` when the site files the song under a collection ("Misc Soundtrack") rather than an artist. */
  artist: string | null;
}

/**
 * Read the song and artist out of a chords link the member pasted (BR-03.10), e.g.
 * `https://tabs.ultimate-guitar.com/tab/eagles/hotel-california-chords-46190`
 * -> "Hotel California" by "Eagles". Only the text of the link is used; nothing is requested from
 * the site. The names come from the link's spelling, so they are a starting point the member
 * corrects (no apostrophes or accents, and a film song may carry the film's name).
 * Returns `null` for anything that is not such a link.
 */
export function parseChordLink(raw: string): ChordLinkInfo | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!(CHORD_SEARCH.hosts as readonly string[]).includes(url.hostname.toLowerCase())) return null;

  const [section, artistSlug, songSlug, ...rest] = url.pathname.split('/').filter(Boolean);
  if (section !== 'tab' || !artistSlug || !songSlug || rest.length > 0) return null;

  let slug = songSlug.toLowerCase().replace(/-\d+$/, '');
  const kind = LINK_KINDS.find((k) => slug.endsWith(`-${k}`));
  if (kind) slug = slug.slice(0, -(kind.length + 1));
  const title = words(slug);
  if (!title) return null;

  const artist = artistSlug.toLowerCase().startsWith('misc-')
    ? null
    : words(artistSlug.toLowerCase());
  return {
    chordUrl: `https://${url.hostname.toLowerCase()}${url.pathname}`,
    title,
    artist: artist || null,
  };
}
