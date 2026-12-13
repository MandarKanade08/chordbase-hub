// Public surface of the songs feature (ADR-0007). Other features import only from here.
export { createSong, findDuplicates, getSong, getSongBriefs, listSongs } from './service';
export type {
  DuplicateMatch,
  SongBrief,
  SongDetail,
  SongList,
  SongListItem,
  SongSummary,
  SongsCtx,
} from './service';
export { createSongInputSchema, listSongsInputSchema } from './validation';
export type { CreateSongInput } from './validation';
export { getSongSheet } from './sheet';
export type { SongSheet, SongSheetView } from './sheet';
export { SongSearchPanel } from './components/song-search-panel';
export { SongRow } from './components/song-row';
