# 05 — Operation Contracts

Status: Draft v0.3. The app has no public REST API. Reads happen in Server Components via **query functions**; writes are **Server Actions** (commands). Both call the same **service layer** (`src/features/<name>/service.ts`), which holds the business rules and is what tests exercise ([ADR-0005](../adr/0005-authorization-model.md), [ADR-0015](../adr/0015-server-actions-and-service-layer.md)). Route handlers exist only where a file or health response is needed. The only outbound network call the app makes is the MusicBrainz search ([ADR-0017](../adr/0017-musicbrainz-search-in-mvp.md)).

## Conventions

**Call chain:** UI → Server Action (`actions.ts`: parse input with Zod, resolve session) → service (`service.ts`: authorise, rules, DB transaction, activity record) → repository/Drizzle.

**Context.** Every service function receives `ctx = { userId, bandId, role }` produced by `requireMember()` / `requireAdmin()` in `src/lib/auth/guard.ts`. `bandId` comes from the membership row, **never** from input.

**Result type**
```ts
type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string; fieldErrors?: Record<string, string[]> } };
type ErrorCode = 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'VALIDATION' | 'CONFLICT' | 'RATE_LIMITED' | 'INTERNAL';
```
Expected failures are returned, not thrown. Unexpected errors are logged (no PII) and returned as `INTERNAL` with a generic message. Records of another band are reported as `NOT_FOUND`.

**Auth column:** `M` = any active member, `A` = admin only, `—` = public.
**Ids** are UUIDs validated by Zod. Pagination: lists use `{ page ≥ 1, pageSize ≤ 50 }` → `{ items, page, hasNext }` (offset paging; the data set is small, see the M2 note in the [roadmap](07-roadmap-and-traceability.md)).

## Commands (Server Actions)

### Auth and members (FR-01, FR-02)
| Action | Input | Auth | Result / notes | Errors |
|---|---|---|---|---|
| `setupBand` | `{ bandName, name, loginId, email?, password, setupToken? }` | — (only if zero users) | `{ userId }`; creates user+band+admin atomically | `FORBIDDEN` if users exist; `VALIDATION`; `CONFLICT` (login ID or email taken) |
| `checkSignIn` | `{ identifier }` (a login ID, or an email if it has an "@"; BR-01.8) | — | passes, then the sign-in action checks the password; one attempt counter per account | generic `UNAUTHENTICATED`; `RATE_LIMITED` |
| `signIn` / `signOut` | via auth library endpoints (`/api/auth/*`) | — / M | session cookie | generic failure message; `RATE_LIMITED` |
| `createInvite` | `{ email? }` | A | `{ url, expiresAt }` (token shown once) | `CONFLICT` member limit |
| `revokeInvite` | `{ invitationId }` | A | `{}` | `NOT_FOUND` |
| `acceptInvite` | `{ token, name, loginId, email?, password }` | — | creates user+membership, signs in | `VALIDATION`, `CONFLICT` (login ID or email taken), `NOT_FOUND` (used/expired) |
| `updateSignInDetails` | `{ loginId, email? }` (blank email removes it) | M | own login ID / email changed; the session stays | `VALIDATION`, `CONFLICT` (taken) |
| `createPasswordReset` | `{ userId }` | A | `{ url, expiresAt }` | `NOT_FOUND` |
| `resetPassword` | `{ token, password }` | — | `{}` | `CONFLICT` (used/expired) |
| `updateMyProfile` | `{ name, avatar?, instruments?, bio? }` (`avatar` = key of a built-in picture; blank optional fields clear; BR-02.7) | M | `{}` | `VALIDATION` |
| `changeMyPassword` | `{ currentPassword, newPassword }` | M | `{}` (other sessions revoked) | `VALIDATION` |
| `setMemberRole` | `{ userId, role }` | A | `{}` | `CONFLICT` last admin |
| `setMemberActive` | `{ userId, active }` | A | `{}` | `CONFLICT` last admin |

### Songs (FR-03)
| Action | Input | Auth | Result / notes |
|---|---|---|---|
| `checkDuplicateSongs` | `{ title, artist? }` | M | `{ matches: SongSummary[] }` (also used live while typing) |
| `createSong` | `{ title, artist?, chordUrl?, lyricsUrl?, youtubeUrl?, spotifyUrl?, genre?, tags?, preferredKey?, duration?, notes?, externalSource?, externalId?, confirmNotDuplicate? }` (`duration` is the length: text such as `3:45` from a form, or whole seconds; BR-03.13) | M | `{ song }`. If likely duplicates exist and `confirmNotDuplicate` is not true → `CONFLICT` with `matches` so the UI can prompt (BR-03.1) |
| `updateSong` | `{ id, ...fields }` | M | `{ song }` |
| `getSongSheet` | `{ songId }` | M | `{ song, sheet \| null }` (FR-18) | `NOT_FOUND` |
| `saveSongSheet` | `{ songId, body, key?, capo?, tempo?, note? }` (empty `body` removes the sheet) | M | `{ saved }`; replaces the whole sheet | `VALIDATION`, `NOT_FOUND` |
| `addStarterSongbook` | — | A | `{ added, skipped }`; adds the songs of the starter list the band does not have yet (BR-03.12); repeat-safe | `FORBIDDEN` |
| `checkImport` | `{ songs: { row, values }[] }`, 1–500 songs; `row` is the browser's own number (unique), `values` are texts by field name | M | One verdict per song: `{ row, status: 'ready' \| 'possible' \| 'duplicate' \| 'error', errors, matches, repeats }` (FR-20). Saves nothing. `RATE_LIMITED` above 60 a minute |
| `importSongs` | `{ songs: { row, values, seen, repeatOk }[] }`; `seen` = ids of the look-alikes the member was shown (up to 10), `repeatOk` = was shown that the song is in the list twice | M | `{ added: { row, id }[], skipped: verdict[] }`. Every check is repeated; a song with a look-alike that is not in `seen` is skipped (BR-20.7). `RATE_LIMITED` above 20 in 10 minutes |
| `setSongLink` | `{ id, field: 'chordUrl' \| 'lyricsUrl', url? }` (blank removes) | M | `{ song }`; only that link changes (BR-03.8, BR-03.11). Replaces the retired `setSongStatus` ([ADR-0021](../adr/0021-remove-song-status.md)) |
| `archiveSong` / `restoreSong` | `{ id }` | A | `{}` |

### Online song search (FR-14)
| Action | Input | Auth | Result / notes |
|---|---|---|---|
| `searchSongMetadata` | `{ q }` (3–100 chars) | M | `{ status: 'ok' \| 'disabled' \| 'not_configured' \| 'unavailable', candidates: Candidate[], fromCache: boolean, reason? }`. With `unavailable`, `reason` = `{ kind, message, code? }` says why (BR-14.8): `kind` is one of `timeout`, `certificate`, `dns`, `connection`, `rate_limited`, `busy`, `refused`, `http`, `bad_response`, `paused`; `message` is one sentence for the screen; `code` is the failure's technical name (`HTTP 503`, `SELF_SIGNED_CERT_IN_CHAIN`), never request or member data. Applies the per-member limit (10/min → `RATE_LIMITED`), DB cache, 1 req/s spacing, 3 s timeout and circuit breaker. A missing contact (`not_configured`), a switched-off provider (`disabled`) or a provider failure (`unavailable`) is **not** an error: it returns no candidates and the screen offers manual entry. Candidates already matching a Songbook song carry `existingSongId` (and `existingArchived`). Never writes songs. |
| `searchSongbook` (UI helper) | `{ q }` | M | Up to 5 Songbook matches (archived flagged) shown above the online results |
| `getSearchSettings` | — | A | `{ provider, active: { contact, source: 'env' \| 'settings' } \| null, stored }` |
| `setSearchContact` | `{ contact }` (blank clears) | A | Validated web address or email; placeholders, parentheses and line breaks rejected (`VALIDATION`); logged without the value |

`Candidate` = `{ title, artist?, year?, genre?, durationSeconds?, source: 'musicbrainz', sourceLabel, externalId, existingSongId?, existingArchived? }`. The Songbook group of the add-song screen reuses the `listSongs` query (`q`, limit 5).

### Event song votes (FR-04)
| Action | Input | Auth | Result / notes |
|---|---|---|---|
| `castVote` | `{ setlistItemId, value: 'interested' \| 'not_interested' \| null }` | M | `{ votes }` — always the **caller's own** vote (no user id in input); `null` clears. `CONFLICT` if the event is completed/cancelled or the item is played/skipped |

### Events and setlists (FR-06, FR-07, FR-08)
| Action | Input | Auth | Result / notes |
|---|---|---|---|
| `createEvent` | `{ name, type, startsAt, venue?, description?, copyFrom? }` (`copyFrom` = `event:<id>` or `playlist:<id>` as the form posts it; BR-06.6) | M | `{ event }`. With `copyFrom` the setlist starts as a copy, in the same transaction; a source that is gone, another band's, or a playlist that is not the caller's → `VALIDATION` on `copyFrom`, the same answer in every case, and nothing is created |
| `updateEvent` | `{ id, ...fields }` | M | `{ event }` |
| `setEventStatus` | `{ id, status, markRemainingSkipped? }` | M | `{ event }` |
| `archiveEvent` / `restoreEvent` | `{ id }` | A | `{}` |
| `addSetlistItem` | `{ eventId, songId? \| newSong? (createSong input incl. externalSource/externalId), plannedKey?, planNotes?, position? }` | M | `{ item }`; appends if no position; with `newSong` creates song + item in one transaction (same duplicate guard: `CONFLICT` with `matches` unless `confirmNotDuplicate`); `CONFLICT` if event cancelled |
| `updateSetlistItem` | `{ id, plannedKey?, planNotes? }` | M | `{ item }` |
| `reorderSetlist` | `{ eventId, orderedItemIds: uuid[] }` | M | `{ items }` — must contain exactly the event's current items; else `CONFLICT` (stale view → UI refreshes). One transaction |
| `removeSetlistItem` | `{ id }` | M | `{}` (its votes are deleted with it); `CONFLICT` if played/skipped (BR-07.6) |
| `recordPerformance` | `{ id, status: 'planned'\|'played'\|'skipped', actualKey?, performanceNotes? }` | M | `{ item }`; sets `recorded_by/at` |
| `addUnplannedPerformance` | `{ eventId, songId \| newSong, actualKey?, performanceNotes? }` | M | `{ item }` (`is_unplanned=true`, `played`) |

### Personal playlists (FR-19)
Auth `M*` = any member, and then only for the caller's **own** playlists: one that belongs to somebody else answers `NOT_FOUND` ([ADR-0024](../adr/0024-personal-playlists.md)).

| Action | Input | Auth | Result / notes |
|---|---|---|---|
| `createPlaylist` | `{ name }` | M | `{ id, name }` · `CONFLICT` at 30 playlists |
| `renamePlaylist` | `{ id, name }` | M* | `{ id, name }` |
| `deletePlaylist` | `{ id }` | M* | `{}`; entries are deleted with it |
| `addPlaylistSong` | `{ playlistId, songId }` | M* | `{ playlistId, playlistName, songId, alreadyInPlaylist }` · `NOT_FOUND` (song), `CONFLICT` (archived song, 200 songs) |
| `removePlaylistSong` | `{ id }` (entry) | M* | `{ playlistId }`; later entries move up |
| `setPlaylistItemNote` | `{ id, note? }` (blank clears) | M* | `{ playlistId }` |
| `reorderPlaylist` | `{ playlistId, orderedItemIds }` | M* | new positions · `CONFLICT` when the list is not exactly the current entries |

### Activity (FR-13)
| Query | Input | Auth | Result / notes |
|---|---|---|---|
| `listActivity` (`activity.list`) | `{ area?: 'all' \| 'songs' \| 'events' \| 'votes' \| 'members' \| 'settings', page?, pageSize? }`, read leniently from the URL | A | `{ items: { id, verb, summary, at, entityType, entityId }[], page, hasNext }`, newest first, the caller's band only. Read only. `FORBIDDEN` for members ([ADR-0027](../adr/0027-activity-page-for-admins.md)) |

### Band settings (FR-12)
| Action | Input | Auth | Result |
|---|---|---|---|
| `updateBandSettings` | `{ name, timeZone, memberLimit }` (all three are submitted by the form; limit 1–20 and not below active members + open invitations) | A | `{ name, timeZone, memberLimit, activeMembers, pendingInvites }` |

## Queries (server-only functions)

| Query | Params | Returns | FR |
|---|---|---|---|
| `getHome` | — | `{ nextEvent, recentlyAdded[], recentlyPlayed[], needsWrapUp[] }` | FR-10 |
| `listSongs` | `{ q?, genre?, tag?, sort: recent | title, includeArchived?, page?, pageSize? }` (`neverPlayed`, `notPlayedDays` and the play-based sorts arrive in M5) | `{ items: SongSummary[], page, hasNext }` | FR-03 |
| `listFacets` | — | `{ genres: string[], tags: string[] }` of non-archived songs, for the filter menus | FR-03 |
| `checkDuplicates` | `{ title, artist? }` | `DuplicateMatch[]` (archived ones flagged) | FR-03 |
| `restoreSong` | `{ id }` (admin) | updated song | FR-03 |
| `getSong` | `{ id }` | song + stats + history | FR-03, 09 |
| `listEvents` | `{ scope: 'upcoming'\|'past' }` | events with their song count | FR-06 |
| `getEvent` | `{ id }` | event + ordered setlist items with song info (incl. each song's length), "played before", link URLs and each active member's vote, and `setLength` = `{ seconds, known, unknown }` over the songs not skipped (BR-07.8) | FR-04/07/08 |
| `listPlaylists` | `{ songId? }` | the caller's own playlists by name: `{ id, name, songCount, hasSong }` | FR-19 |
| `getPlaylist` | `{ id }` | the caller's own playlist with its entries in order and each song's links | FR-19 |
| `listMembers` | — | members with picture, instruments and bio; login ID and email for admins only (+ pending invites for admin) | FR-02 |

`SongListItem` = `{ id, title, artist, status, tags, genre, preferredKey, timesPlayed, lastPlayedAt, lastKey, archived }`.

## Route handlers

| Route | Method | Auth | Behaviour |
|---|---|---|---|
| `/api/auth/[...all]` | GET/POST | — | Auth library endpoints |
| `/api/health` | GET | — | `{ status: 'ok', db: 'ok'\|'down' }`, no data, no secrets; `503` if DB down |
| `/api/export/json` | GET | A | `Content-Disposition: attachment`; schema-versioned band export (FR-12, `exportVersion` now 5, format in `src/lib/backup/format.ts`); `403` for members; signed-out callers are redirected to sign in; `Cache-Control: no-store` |
| `/api/export/csv?kind=songs\|performances` | GET | A | CSV with formula-injection-safe cells (prefix `'` for `= + - @`) |
| `/api/events/[id]/calendar` | GET | M | `Content-Type: text/calendar`, `Content-Disposition: attachment; filename="<event-name>.ics"`: the event as one iCalendar event (BR-06.7), built from `getEvent`, so another band's or an unknown id is `404`; an id that is not a UUID is `404` without a query; signed-out callers are redirected to sign in; `Cache-Control: no-store` |
| `/manifest.webmanifest` | GET | — | The web app manifest (BR-15.1): name, start page, colours, icons. No band data |

## Authorisation matrix (source of truth for tests)

`requireMember` = signed in + active membership. `requireAdmin` additionally role = admin. The test `authz.matrix.test.ts` iterates every command above with (anonymous, deactivated, member, admin, member-of-other-band) and asserts the expected outcome. **Adding an operation without adding it to the matrix fails the test** (registry check) — see [06-test-strategy](06-test-strategy.md).

## Implementation notes (M4)

- `listEvents` uses offset paging (`page`, `pageSize`, default 50) like the Songbook list; `scope` `past` covers completed and cancelled events, `upcoming` planning ones. Archived events are hidden unless `includeArchived`.
- `setEventStatus` takes `markRemainingSkipped` (completing only): still-planned items become `skipped`.
- `addSetlistItem` returns `{ id, songId, position, alreadyInSetlist }`; the browser calls it as a plain function (`addSongToEventAction`) and receives the `CONFLICT` duplicate matches in the result. Archived songs and archived events are refused with `CONFLICT`.
- Setlist commands return `NOT_FOUND` for ids of other bands, exactly as for unknown ids.

## Implementation notes (M5)

- `listSongs` also accepts `neverPlayed` and `notPlayedDays` (1–3650; they add up when both are given) and the sorts `most_played` and `least_recent` (never-played songs first). Each item carries `timesPlayed`, `lastPlayedAt` and `lastKey`.
- `getSong` returns `stats` (`timesPlayed`, `eventsPlayed`, `lastPlayedAt`, `lastKey`, `keys`, `longestGapDays`) and `plays` (newest first: event, date, planned and actual key, notes, unplanned flag).
- `recordPerformance` returns `CONFLICT` for cancelled or archived events. `addUnplannedPerformance` takes the same duplicate guard as `addSetlistItem` and defaults the actual key to the song's preferred key.
