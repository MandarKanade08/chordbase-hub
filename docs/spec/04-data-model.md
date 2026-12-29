# 04 — Data Model

Status: Draft v0.3. PostgreSQL (Neon in production, PGlite in tests). Schema is defined in code with Drizzle (`src/db/schema/*.ts`) and migrated with `drizzle-kit`; this document is the contract the code must satisfy. If code and this file disagree, fix one in the same change.

## Principles

1. **Separate concepts** — Song (catalogue) vs. Setlist item (plan, votes and performance of a song at one event). Suggestions as a separate concept were removed in v0.3. See [ADR-0006](../adr/0006-song-suggestion-performance-separation.md) (amended) and [ADR-0016](../adr/0016-event-scoped-informational-votes.md).
2. **Derive, don't store** — last played, times played, previous keys, longest gap: computed from `setlist_items`. The length of a set is the sum of its songs' lengths, added up on read (BR-07.8).
3. **Every business row has `band_id`**, and cross-table foreign keys are *composite* `(band_id, id)` so a row can never reference another band's data (defence in depth for future multi-band).
4. **No hard deletes of history** — archive columns, cancel statuses.
5. **Auth tables belong to the auth library** (Better Auth: `user`, `session`, `account`, `verification`). App tables reference `user.id` (text). Only `src/lib/auth/` touches auth tables directly. One column there is ours: `user.username`, the **login ID** (text, not null, unique, check `^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$`), declared to the library as an additional field so its schema check accepts it. `user.email` stays not null and unique because the library requires it; a member without an email holds the placeholder `<user id>@no-email.invalid`, which never leaves `src/lib/auth` ([ADR-0020](../adr/0020-login-id-and-optional-email.md)).
6. Timestamps are `timestamptz` (UTC). IDs are `uuid` (`gen_random_uuid()`) except auth-library ids (text).

## Entity overview

```mermaid
erDiagram
  bands ||--o{ band_members : has
  bands ||--o{ invitations : issues
  bands ||--o{ songs : owns
  bands ||--o{ events : owns
  events ||--o{ setlist_items : contains
  songs ||--o{ setlist_items : "played as"
  setlist_items ||--o{ setlist_item_votes : receives
  bands ||--o{ activity_events : logs
  user ||--o{ band_members : "is"
  user ||--o{ setlist_item_votes : casts
  user ||--o{ playlists : owns
  playlists ||--o{ playlist_items : contains
  songs ||--o{ playlist_items : "listed in"
```

## Tables

Legend: **PK** primary key · **FK** foreign key · `?` nullable · all `created_at/updated_at` default `now()`.

### `bands`
`id` PK · `name` text not null · `time_zone` text not null default `'UTC'` (IANA) · `member_limit` int not null default 8 (check 1–20) · `created_at`.

### `band_members`
`band_id` FK · `user_id` text FK→`user.id` · `role` enum(`admin`,`member`) · `active` bool default true · `avatar?` text (key of a built-in picture, ≤ 40) · `instruments?` text (≤ 80) · `bio?` text (≤ 500) · `joined_at`. **PK (band_id, user_id)**. A user belongs to exactly one band in this version (unique `user_id`).

### `invitations`
`id` PK · `band_id` FK · `kind` enum(`invite`,`password_reset`) · `token_hash` text unique not null (SHA-256 of the token; the token is never stored) · `email?` · `role` enum default `member` · `target_user_id?` (for resets) · `expires_at` · `used_at?` · `revoked_at?` · `created_by` · `created_at`.

### `songs`
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `band_id` | uuid FK not null | |
| `title` | text not null | 1–200 chars |
| `artist?` | text | ≤ 200 |
| `normalized_title` | text not null | see [Normalisation](#normalisation); set by service, never by client |
| `normalized_artist` | text not null default `''` | |
| `chord_url?`, `lyrics_url?`, `youtube_url?`, `spotify_url?` | text | `http(s)` only, ≤ 2000 |
| `genre?` | text | ≤ 60 |
| `tags` | text[] not null default `{}` | each ≤ 30 chars, max 10, lower-cased |
| `preferred_key?` | text | [key format](#musical-key-format) |
| `duration_seconds?` | int | How long the song runs, in whole seconds; null = not known. Check 1–7200 (BR-03.13). Migration `0010_song_length` |
| `notes?` | text | ≤ 4000 |
| `external_source?`, `external_id?` | text | Informational reference to where the metadata came from (e.g. `musicbrainz` + recording MBID). Never unique, never used for identity ([FR-14](01-functional-requirements.md#fr-14-song-search-and-external-metadata-musicbrainz--mvp)) |
| `archived_at?` | timestamptz | non-null = archived (admin action) |
| `created_by`, `created_at`, `updated_by`, `updated_at` | | |

Constraints/indexes: **unique `(band_id, id)`** (target of composite FKs) · index `(band_id, normalized_title, normalized_artist)` for duplicate checks · index `(band_id, archived_at)` · **no** unique on title/artist (covers/arrangements are allowed, BR-03.1). Search uses `ILIKE '%q%'` on the normalised columns (fine at ≤ 2,000 rows; revisit with `pg_trgm` if needed — [ADR-0003](../adr/0003-database-and-orm.md)).

### `song_sheets`
`song_id` uuid **PK** (so at most one sheet per song) · `band_id` FK · `body` text not null (1–20,000 characters, check) · `key?` text · `capo?` int (0–11, check; "no capo" is stored as null) · `tempo?` int (30–300, check) · `note?` text (≤ 200, check) · `created_by`, `created_at`, `updated_by`, `updated_at`. Composite FK `(band_id, song_id)→songs(band_id,id)` `ON DELETE CASCADE`: a sheet can only belong to a song of the same band. A separate table so that song lists never load the text ([FR-18](01-functional-requirements.md#fr-18-chord-sheets--mvp-stage-1), [ADR-0022](../adr/0022-in-app-chord-sheets.md)). Migration `0007_song_sheets`.

### `events`
`id` PK · `band_id` FK · `name` text not null (≤ 120) · `type` enum(`rehearsal`,`jam`,`gig`,`private`,`other`) · `starts_at` timestamptz not null · `venue?` · `description?` · `status` enum(`planning`,`completed`,`cancelled`) default `planning` · `archived_at?` · audit columns. **unique `(band_id, id)`** · index `(band_id, status, starts_at)`.

### `setlist_items`
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `band_id` | uuid | |
| `event_id` | uuid | composite FK to events |
| `song_id` | uuid | composite FK to songs |
| `position` | int not null | ≥ 1; **unique `(event_id, position)` DEFERRABLE INITIALLY DEFERRED** ([ADR-0014](../adr/0014-setlist-ordering.md)) |
| `status` | enum(`planned`,`played`,`skipped`) default `planned` | |
| `planned_key?` | text | key format |
| `actual_key?` | text | set when played |
| `plan_notes?` | text | arrangement/plan notes (≤ 2000), shown on the setlist row |
| `performance_notes?` | text | what happened (≤ 2000) |
| `is_unplanned` | bool default false | impromptu songs |
| `recorded_by?`, `recorded_at?` | | set on played/skipped/perf edits |
| audit columns | | |

**unique `(band_id, id)`** (target of the votes' composite FK). Checks: `status <> 'played' or recorded_by is not null`; `actual_key is null or status = 'played'`. Index `(song_id)` and `(band_id, status)` for history queries. The same `song_id` may repeat within an event.

### `setlist_item_votes`
`id` PK · `band_id` · `setlist_item_id` · `user_id` · `value` enum(`interested`,`not_interested`) · `created_at` · `updated_at`. Composite FK `(band_id, setlist_item_id)→setlist_items(band_id,id)` with `ON DELETE CASCADE` (removing a planned item removes its votes, BR-04.6). **unique `(setlist_item_id, user_id)`** (NFR-10). "No vote" = no row; clearing deletes the row. **Informational only:** no other table, query or rule reads this table except the event page and the export ([FR-04](01-functional-requirements.md#fr-04-event-song-votes-view-only--mvp)).

### `playlists`
`id` PK · `band_id` FK · `owner_id` FK → user (the member the playlist belongs to; every query filters by it, [ADR-0024](../adr/0024-personal-playlists.md)) · `name` text not null (1–80 characters, check) · `created_at` · `updated_at`. **unique `(band_id, id)`** · index `(band_id, owner_id)`.

### `playlist_items`
`id` PK · `band_id` · `playlist_id` · `song_id` · `position` int (≥ 1, check) · `note?` text (≤ 200, check) · `created_at` · `updated_at`. Composite FK `(band_id, playlist_id)→playlists(band_id, id)` **on delete cascade**; composite FK `(band_id, song_id)→songs(band_id, id)` on delete restrict. **unique `(playlist_id, position)` deferrable initially deferred** (hand-written in migration `0009`, as for setlists); **unique `(playlist_id, song_id)`**. Not read by any statistic.

### `activity_events`
`id` PK · `band_id` · `actor_id` · `verb` text · `entity_type` text · `entity_id` uuid? · `summary` text (snapshot, e.g. "Arjun added Hotel California to Friday Jam") · `created_at`. Index `(band_id, created_at desc)`. Append-only; written in the same transaction as the mutation. Read by the admins' activity page only (FR-13, [ADR-0027](../adr/0027-activity-page-for-admins.md)), newest first by `(created_at, id)`; the first part of `verb` (`song`, `event`, `setlist`, `performance`, `vote`, `member`, `band`, `settings`, `export`) is what the page filters on.

### `rate_limits`
`key` text PK (e.g. `signin:<account-hash>:<ip-hash>`; hashed so no PII is stored) · `count` int · `window_start` timestamptz. Used for sign-in, link-redemption and per-member online-search (10/min) throttling without Redis ([ADR-0004](../adr/0004-authentication.md)). Not band-scoped; rows older than 1 day are purged opportunistically on write.

### `metadata_cache`
`provider` text · `query_key` text (normalised query, ≤ 200 chars) · `results` jsonb (candidates, ≤ 8) · `fetched_at` timestamptz. **PK `(provider, query_key)`**. Holds public catalogue data only (no member data); entries older than 7 days are ignored and overwritten ([FR-14](01-functional-requirements.md#fr-14-song-search-and-external-metadata-musicbrainz--mvp) BR-14.4). Not band-scoped, not exported.

### `app_settings`
`key` text PK · `value` text · `updated_by` FK user · `updated_at` timestamptz. Deployment-level settings an admin can change in the app (one band per deployment). So far one key: `musicbrainz.contact`. Environment variables win where both exist. Never holds secrets.

## Enums

`member_role: admin|member` · `invitation_kind: invite|password_reset` · `event_type: rehearsal|jam|gig|private|other` · `event_status: planning|completed|cancelled` · `vote_value: interested|not_interested` · `setlist_status: planned|played|skipped`.
(Archived is a timestamp, not a status. The former `song_status` enum and `songs.status` column were dropped by migration 0006, [ADR-0021](../adr/0021-remove-song-status.md).)

## Normalisation

Function `normalizeForMatch(s)` in `src/lib/text/normalize.ts` (pure, unit tested):
1. Unicode NFD.
2. Remove combining marks **only after Latin letters** (so `Beyoncé` = `Beyonce`, but Devanagari vowel signs are preserved).
3. Lower-case; `&` → `and`.
4. Remove bracketed qualifiers `(...)`, `[...]` and trailing `- live|acoustic|remastered…` / `feat.|ft. …` segments **for duplicate matching only**.
5. Replace punctuation with a space; collapse whitespace; trim; drop a leading `the `.

Stored `normalized_title/artist` use steps 1–3 and 5 (keeping qualifiers, so search finds "Live"). The duplicate check normalises the *query* with step 4 as well and compares against stored values also passed through step 4 at query time (in the service). Test table in `normalize.test.ts` is the executable spec.

## Musical key format

Canonical text: tonic `A–G`, optional `#` or `b`, optional `m` for minor. Regex `^[A-G](#|b)?m?$`. Examples: `G`, `F#m`, `Bb`, `Em`. Display: `G Major`, `F# Minor`. No enharmonic auto-conversion (`F#` and `Gb` are distinct strings; users type what their chart says). Picker offers the 24 common keys plus free-form fallback via the same regex. Implemented in `src/lib/music/key.ts`.

## Derived statistics (reference queries)

```sql
-- per song: plays, last played, last key (Songbook list; one aggregate query)
select s.id,
       count(si.*) filter (where si.status = 'played')                   as times_played,
       max(e.starts_at) filter (where si.status = 'played')              as last_played_at,
       (array_agg(si.actual_key order by e.starts_at desc)
          filter (where si.status = 'played'))[1]                        as last_key
from songs s
left join setlist_items si on si.song_id = s.id and si.band_id = s.band_id
left join events e         on e.id = si.event_id and e.status <> 'cancelled'
where s.band_id = $1
group by s.id;
```
Longest gap is computed in TypeScript from the ordered play dates of one song (`src/features/songs/stats.ts`, pure function, unit tested). Cancelled events are excluded (BR-09.2).

## Migrations

- Generated by `drizzle-kit generate` into `drizzle/` and committed; hand-edited SQL (deferrable unique, partial indexes, check constraints) lives in the same migration files with comments.
- Forward-only. Destructive changes need an ADR and an export first.
- A migration test applies all migrations to an empty PGlite and then runs the constraint tests.
- Seed data (`npm run db:seed`) is for local development only and refuses to run when `NODE_ENV=production`.


## Implementation notes (M2)

- Tables `songs` and `activity_events` (migration `0002_songs_and_activity`). `songs` has a unique `(band_id, id)` key for band-scoped foreign keys later, an index on `(band_id, normalized_title, normalized_artist)` for the duplicate check and one on `(band_id, archived_at)` for list filtering.
- Normalisation lives in `src/lib/text/normalize.ts`. Stored form: lower case, accents removed, apostrophes **removed** (so "Don't" and "Dont" match; the rule "punctuation → space" is applied to every other mark), whitespace collapsed. Match form additionally drops bracketed qualifiers, trailing "- live / acoustic / remaster / year" parts and "feat." credits.
- Duplicate rule (BR-03.1): core titles equal and (either artist empty or artists equal). Compared in memory across all songs of the band, archived ones included.
- Bulk upload (FR-20) needs no table and no migration. Its wider search for look-alikes is `src/features/songs/import-match.ts`; everything the rule above finds, it finds too (tested on the starter songbook).
- Genre keeps the capitalisation typed and is compared case-insensitively; tags are stored lower-cased and de-duplicated (at most 10, 30 characters each).

## Implementation notes (M4)

- Tables `events`, `setlist_items` and `setlist_item_votes` (migration `0004_events_setlists_votes`). `events` and `songs` carry a unique `(band_id, id)`; `setlist_items` references both through composite foreign keys (`ON DELETE RESTRICT`), so an item can never point at another band's event or song. Votes reference their item through a composite key with `ON DELETE CASCADE`.
- `UNIQUE (event_id, position)` is `DEFERRABLE INITIALLY DEFERRED` (hand-written in the migration); the commands rewrite positions inside one transaction.
- Check constraints: name length 1–120, `position >= 1`, a played item has `recorded_by`, `actual_key` only on played items, notes at most 2000 characters. Enums: `event_type`, `event_status`, `setlist_status`, `vote_value`.
- `starts_at` is a UTC instant. The create/edit form sends a `datetime-local` string that the service reads in the band's time zone (`src/lib/time/zoned.ts`); a time skipped by daylight saving moves forward, a repeated time takes the later instant.
- "Played before" is derived: played items of the same song in other events of the band (count and latest event date). No stored counters.

## Implementation notes (M5)

- No migration. Recording uses the `actual_key`, `performance_notes`, `is_unplanned`, `recorded_by` and `recorded_at` columns added in `0004`. Moving an item to `planned` clears the last four; `skipped` keeps notes and the recorder but no key (the constraint allows an actual key only on played items).
- The reference query above is implemented as correlated sub-selects (`src/features/songs/plays.ts`) so it can be filtered and sorted inside the list query. Latest key = key of the most recent played item (ties by position).

## Implementation notes (song length, migration 0010)

- Migration `0010_song_length` adds `songs.duration_seconds` (nullable integer) and the check `songs_duration_range` (1 to 7200). It rewrites no row: every existing song keeps all its values and has "not known" (null) in the new column. The previous release never names the column, so it keeps reading and writing songs on the migrated database; a test applies the migration to a database that already holds songs and then inserts one the old way (`src/db/migrations.test.ts`).
- No other table changed for the event tools, the wrapped chord sheets, the activity page or the installable app: starting an event from another list writes ordinary `setlist_items`; wrapping, ChordPro and the scroll's pace are decided when a sheet is shown and the stored text stays as typed; the activity page reads rows that have been written since migration `0002`.
- Export format version 5 adds `durationSeconds` to each song. Restore brings a version 1 to 4 file forward by giving every song `null` there.
- `metadata_cache.results` may now carry `durationSeconds` per candidate. Entries cached before this release lack it and are simply shown without a length until they expire (7 days).
