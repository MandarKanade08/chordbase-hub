# 07 — Roadmap, Milestones and Traceability

Status: Draft v0.3. Build order is vertical slices; each milestone ends with: tests green, docs updated, ADRs written, `CHANGELOG.md` entry, **no commit/publish** (everything stays local).

## Milestones (MVP)

**Progress:** M0–M6 done (2026-12-10). Next: M7 (Hardening).

**After M6 (2026-12-13), owner requests.** Sign-in by login ID with an optional email ([ADR-0020](../adr/0020-login-id-and-optional-email.md), BR-01.8); member profile with a built-in picture, instruments and bio (BR-02.7); the song status and the event readiness that depended on it removed ([ADR-0021](../adr/0021-remove-song-status.md)); Find chords by song name, quick add from a chords link, and a lyrics link (BR-03.8 to BR-03.11). Migrations `0005` and `0006`; export format version 2. Then: the starter songbook (BR-03.12) and **chord sheets, stage 1** ([FR-18](01-functional-requirements.md#fr-18-chord-sheets--mvp-stage-1), [ADR-0022](../adr/0022-in-app-chord-sheets.md)): migration `0007`, export format version 3. Planned: FR-18 stage 2 (transpose, timed scroll, ChordPro) and stage 3 (setlist play mode, offline).

**After a review of the product and of comparable band tools (2026-12-25), owner requests.** Built in one release, with one additive migration (`0010`: an optional length on songs) and export format version 5: an installable app with its own icon (BR-15.1, [ADR-0026](../adr/0026-installable-web-app.md)); copying a setlist as text, sharing it, a calendar file for an event, and starting an event from an earlier setlist or an own playlist (BR-06.6, BR-06.7); song length, the length of a set and a scroll paced to the song (BR-03.13, BR-07.8, BR-18.12); chord sheets that wrap on a phone and accept ChordPro (BR-18.11, BR-18.13, [ADR-0025](../adr/0025-wrapped-sheets-and-chordpro.md)); the activity page for admins (BR-13.1, [ADR-0027](../adr/0027-activity-page-for-admins.md)); and the reason shown when online search fails (BR-14.8). Proposed in the same review and **not** built, in the order suggested: who is coming to an event (Going / Maybe / Can't, one new table); a "what is new" list for members and a backup reminder for admins; offline use of the next setlist. M7 (the end-to-end run of the main journey) is still open.

**Chord shapes (2026-12-27), owner request.** Shapes for guitar and keys in the play view, and more chord spellings read and transposed (BR-18.14 to BR-18.16, [ADR-0028](../adr/0028-chord-shapes.md)). No migration, no new dependency, export format unchanged.

**M6 notes.** Home reads through the events feature's public queries (next event, needs wrap-up, recent performances) plus the Songbook list, in a small `home` feature that only composes them. Activity recording is now complete for every command that changes data: votes (set and cleared), setlist item edits and reorders, member joins, role changes and (de)activations, band settings and export downloads were added; this reverses the M4 note in ADR-0016. Band settings live in the members service. The Settings page lists archived songs and events through an `archivedOnly` option of the two list queries and restores them with the existing restore commands. Export is a read-only module in `src/lib/backup` (format, export, CSV, restore, HTTP helpers) used by two route handlers and by the `db:restore` script; the format includes member emails and the active flag (spec update to BR-12.1) because a restore needs them. Restore loads only into an empty database inside one transaction, keeps all ids and gives only the first active admin a password (`RESTORE_ADMIN_PASSWORD`). The round trip (export → restore into a fresh database → identical export) is a test. Signed-out requests to the export routes are redirected to sign-in by the proxy; members get `403` from the service. No migration in this milestone.

**M5 notes.** Recording and statistics need no new table: performances are columns of `setlist_items` created in M4, and every number is derived (BR-09.1). Play statistics are read with plain SQL from the songs feature (`src/features/songs/plays.ts`) so that songs and events do not import each other; the Songbook list uses correlated sub-selects in one query (BR-09.4). Recording is refused on cancelled and archived events. "Not played in N days" accepts any 1–3650 in the URL; the filter menu offers 30, 90 and 180. The authorisation matrix covers the two new operations, and the coverage gate now includes the setlist, performance, plays and stats modules. The test-runner hook timeout was raised to 60 s because every database test file boots its own PGlite.

**M4 notes.** Events, setlist items and votes live in one feature module (`src/features/events`) because they share one transaction boundary: every setlist change locks the event row first. Events use offset paging like the Songbook. The date field is a `datetime-local` value read in the band time zone (`lib/time/zoned`). The position uniqueness is deferrable (hand-written in migration 0004). Reordering sends the whole ordered id list; a stale list gets `CONFLICT`. Adding with a new song creates the song and the item in one transaction. Cancelled events accept no new songs and archived events no setlist changes; completed events still accept songs (adding something afterwards is allowed). The event page also shows "played before" from performance rows; recording performances is M5, so until then that field stays empty in the app.

**M3 notes.** The MusicBrainz contact comes from `MUSICBRAINZ_CONTACT` when it is a real value, otherwise from a setting an admin saves under **Settings** (a new minimal page; M6 adds band settings to it). Without either, online search is off and the add-song screen says so; manual entry is unaffected. No live MusicBrainz call was made while building: the adapter is tested against hand-built fixtures and a local stand-in server.

**M2 notes.** Offset pagination (`page`, 50 per page) replaces the cursor in the first version of the Songbook list; sorting is *Recently added* and *Title* until performance data exists. Play-history filters and sorts (never played, not played in N days, most played, least recently played) move to M5, which creates the data they need. Activity recording (FR-13) started in M2 for the song commands, in the same transaction as the change; the remaining commands follow in their own milestones and the feed UI is Phase 2.

| # | Milestone | Delivers | FRs | Docs to complete in the same milestone |
|---|---|---|---|---|
| M0 | **Scaffold** | Next.js + TS strict, Tailwind/shadcn, Drizzle, PGlite test harness, lint/format, `verify` script, `.env.example`, health route, layout shell (nav: Home · Songbook · Events) | NFR-14/15/17 | Development guide; ADR status check |
| M1 | **Auth and members** | Setup, login, invite/reset links, guards, roles, members page, authz matrix harness | FR-01, FR-02 | Deployment guide (env vars, first admin); security notes |
| M2 | **Songbook** | CRUD, normalisation, duplicate guard, Songbook search/filter/sort, archive | FR-03 | Usage guide: Songbook |
| M3 | **Online song search (MusicBrainz)** | `SongMetadataProvider` interface, MusicBrainz adapter, cache, rate limits, circuit breaker, unified add-song search UI (Songbook → MusicBrainz → manual) | FR-14 | Usage guide: Adding songs; ADR-0017 verified against the live API shape (one manual, owner-approved call; see Q-5) |
| M4 | **Events, setlists and votes** | Events, setlist editor using the unified search, reorder, keys, links on each row, view-only per-member votes | FR-04, FR-06, FR-07 | Usage guide: Events and voting; ADR-0014/0016 verified |
| M5 | **Performance and history** | Played/skipped, actual key, unplanned songs, derived stats, song history | FR-08, FR-09 | Usage guide: After the event |
| M6 | **Home, settings, export** | Home, activity recording, band settings, export + `db:restore` CLI (round-trip tested) | FR-10, FR-12, FR-13 | Usage guide complete; backup/restore section verified |
| M7 | **Hardening** | e2e DoD scenario (incl. provider-down run), a11y, mobile pass, coverage gate, add-a-feature recipe proven with a sample feature, docs review | all MVP, NFR-* | Final README, deployment dry-run notes |

## Phase 2 (after the band is using it)

FR-15 offline setlist (the installable half is built), FR-16 advanced filters, undo toasts, attendance for an event. Each begins with a short spec update + ADR. The FR-13 feed on Home was replaced by the admins' activity page ([ADR-0027](../adr/0027-activity-page-for-admins.md)).

## Phase 3

FR-17 AI metadata provider (implements the same `SongMetadataProvider` interface), recommendations, setlist balancing, PDF export, statistics.

## Backlog (not scheduled)

Withdrawn or deferred by the owner in v0.3. Not planned; listed so the history is not lost:
- Suggestions board (general suggestions, shortlist/accept/decline workflow) — removed ([ADR-0016](../adr/0016-event-scoped-informational-votes.md)).
- Discussion comments (former FR-05).
- Vote-driven features: using votes in sorting, filters, statistics or decisions.
- Dedicated rehearsal view (former FR-11).

## Traceability

Maintained as milestones land. Test column is filled with the file/test names when written.

| Requirement | Spec | Screens | Operations | Tables | Tests |
|---|---|---|---|---|---|
| FR-01 | [01](01-functional-requirements.md#fr-01-authentication-and-first-run-setup--mvp) | /setup /login /no-access | setupBand, checkSignIn (+ signIn/signOut actions) | user, bands, band_members, rate_limits | `service.test.ts`, `validation.test.ts`, `create-auth.test.ts`, `login-id.test.ts`, `src/db/migrations.test.ts`, `authz.matrix.test.ts` |
| FR-02 | [01](01-functional-requirements.md#fr-02-members-and-invitations--mvp) | /members /join /reset /profile /help | createInvite, acceptInvite, createResetLink, redeemReset, setRole, setActive, updateProfile, updateSignInDetails, changePassword | invitations, band_members | `service.test.ts`, `validation.test.ts`, `src/lib/avatars/avatars.test.ts`, `src/lib/markdown/markdown.test.ts` (Help page), `authz.matrix.test.ts` |
| FR-03 | [01](01-functional-requirements.md#fr-03-songbook--mvp) | /songs /songs/new /songs/[id] | createSong, updateSong, setSongLink, addStarterSongbook, archiveSong, restoreSong, listSongs, listFacets, checkDuplicates | songs | `src/features/songs/service.test.ts` (incl. song length), `src/lib/music/duration.test.ts`, `src/db/migrations.test.ts` (0010), `src/features/songs/starter-songbook.test.ts`, `src/lib/music/chords.test.ts`, `src/lib/text/normalize.test.ts`, `src/test/authz.matrix.test.ts` |
| FR-04 | [01](01-functional-requirements.md#fr-04-event-song-votes-view-only--mvp) | /events/[id] | castVote | setlist_item_votes | `src/features/events/setlist.test.ts` |
| FR-06 | [01](01-functional-requirements.md#fr-06-events--mvp) | /events, /events/new, /events/[id], /api/events/[id]/calendar | createEvent (incl. `copyFrom`), updateEvent, setEventStatus, archiveEvent, restoreEvent, listEvents, getEvent | events, setlist_items | `src/features/events/service.test.ts`, `src/test/event-copy.test.ts` (BR-06.6), `src/features/events/share.test.ts` and `src/lib/calendar/ics.test.ts` (BR-06.7), `src/lib/time/zoned.test.ts` |
| FR-07 | [01](01-functional-requirements.md#fr-07-setlists--mvp) | /events/[id], /songs/[id] | addSetlistItem, updateSetlistItem, reorderSetlist, removeSetlistItem | setlist_items | `src/features/events/setlist.test.ts`, `src/features/events/service.test.ts` (incl. the length of a set, BR-07.8) |
| FR-08 | [01](01-functional-requirements.md#fr-08-performance-tracking--mvp) | /events/[id] (Record) | recordPerformance, addUnplannedPerformance | setlist_items | `src/features/events/performance.test.ts` |
| FR-09 | [01](01-functional-requirements.md#fr-09-song-history-and-derived-stats--mvp) | /songs/[id], /songs | getSong, listSongs | (derived) | `src/features/songs/stats.test.ts`, `src/features/events/performance.test.ts` |
| FR-10 | [01](01-functional-requirements.md#fr-10-home-page--mvp) | /home | getHome | (derived) | `src/test/home.test.ts` |
| FR-12 | [01](01-functional-requirements.md#fr-12-band-settings-archiverestore-data-export--mvp) | /settings | updateBandSettings, export routes | bands | `src/features/members/band-settings.test.ts`, `src/test/backup.test.ts` (JSON schema, no password fields, CSV injection, restore round trip) |
| FR-13 | [01](01-functional-requirements.md#fr-13-activity-recording-and-the-activity-page--mvp-record-page-built) | /activity (admin) | (all commands record); listActivity | activity_events | `src/features/songs/service.test.ts`, `src/test/activity.test.ts` (votes, setlist, members), `src/features/events/*.test.ts`, `src/test/activity-list.test.ts` (the page), `src/test/authz.matrix.test.ts` |
| FR-14 | [01](01-functional-requirements.md#fr-14-song-search-and-external-metadata-musicbrainz--mvp) | /songs/new, /settings, event "Add song" | searchSongMetadata, getSearchSettings, setSearchContact, createSong, addSetlistItem | metadata_cache, app_settings, songs | `src/features/songs/online-search.test.ts`, `src/lib/metadata/metadata.test.ts`, `src/lib/metadata/failure.test.ts` (BR-14.8), `src/features/settings/service.test.ts`, `src/features/events/setlist.test.ts` |
| FR-15 | [01](01-functional-requirements.md#fr-15-installable-app-and-offline--install-built-offline-p2) | /manifest.webmanifest, icons in `public/` | (none) | (none) | `src/app/manifest.test.ts` |
| FR-18 | [01](01-functional-requirements.md#fr-18-chord-sheets--mvp-stage-1) | /songs/[id]/sheet, /songs/[id]/sheet/edit, /songs/[id], /events/[id] | getSongSheet, saveSongSheet | song_sheets | `src/features/songs/sheet.test.ts`, `src/lib/music/sheet.test.ts` (incl. ChordPro and wrapping), `src/lib/music/transpose.test.ts`, `src/lib/music/sheet-key.test.ts`, `src/lib/music/chord-name.test.ts`, `src/lib/music/chord-shapes.test.ts`, `src/lib/music/autoscroll.test.ts` (incl. fitted to the song), `src/test/song-sheets.test.ts`, `src/test/backup.test.ts`, `src/test/authz.matrix.test.ts` |
| FR-19 | [01](01-functional-requirements.md#fr-19-personal-playlists--after-mvp) | /playlists, /playlists/[id], /songs/[id], /songs/[id]/sheet | listPlaylists, getPlaylist, createPlaylist, renamePlaylist, deletePlaylist, addPlaylistSong, removePlaylistSong, setPlaylistItemNote, reorderPlaylist | playlists, playlist_items | `src/test/playlists.test.ts`, `src/test/backup.test.ts`, `src/test/authz.matrix.test.ts` |
| FR-20 | [01](01-functional-requirements.md#fr-20-bulk-upload--after-mvp) | /songs/bulk | checkImport, importSongs | songs, rate_limits | `src/features/songs/import.test.ts`, `src/features/songs/import-file.test.ts`, `src/features/songs/import-match.test.ts`, `src/features/songs/import-review.test.ts`, `src/lib/csv/csv.test.ts`, `src/lib/music/key.test.ts` (`readKey`), `src/test/authz.matrix.test.ts` |

Retired ids: FR-05, FR-11 (never reuse).

## Open questions (answered by adopting the defaults, 2026-12-09)

| # | Question | Default (adopted) | Needed by |
|---|---|---|---|
| Q-1 | Which licence will the public repo use? | No `LICENSE` file is added (a licence is the owner's legal choice); owner picks one at upload | Upload |
| Q-3 | Band time-zone default? | Browser time zone of the first admin at setup. **Built:** the setup form is pre-filled from the browser and stays editable | M1 |
| Q-4 | Are 5 event types enough? | Five types as specified (rehearsal, jam, gig, private, other); more can be added later with a small migration. **Built** | M4 |
| Q-5 | MusicBrainz contact and a live call? | **Contact:** placeholder in `.env.example`; `MUSICBRAINZ_CONTACT` is used when set, otherwise an admin enters it under **Settings**; online search stays off until a real value exists. **Live call:** not made; fixtures are hand-built from the public API docs. Do one supervised check before relying on it (see ADR-0017) | M3 |

Closed: Q-2 (product name) → `chordbase-hub` / "ChordBase Hub" (v0.3).
