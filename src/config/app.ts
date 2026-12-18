import pkg from '../../package.json';

/** Product-level constants. Rename the product here (and in package.json/README). */
export const APP = {
  name: 'ChordBase Hub',
  slug: 'chordbase-hub',
  version: pkg.version,
  description: "Your band's songbook, setlists and play history.",
  /** Used in the MusicBrainz User-Agent (see ADR-0017). */
  userAgentName: 'ChordBaseHub',
} as const;

/** Product limits referenced by the spec (NFR-02, FR-02). */
export const LIMITS = {
  defaultMemberLimit: 8,
  maxMemberLimit: 20,
  pageSize: 50,
  /** Personal playlists (FR-19): per member, and songs in one playlist. */
  maxPlaylistsPerMember: 30,
  maxPlaylistSongs: 200,
} as const;
