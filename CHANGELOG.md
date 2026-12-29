# Changelog

All notable changes to this project are documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning: [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added (bulk upload; 2026-12-29)

Asked for by the owner. No migration, no new dependency, no public API, no call to any other site.

- **Bulk upload** (FR-20, [ADR-0029](docs/adr/0029-bulk-upload-from-a-list.md)): paste a list from a spreadsheet or an AI chat, or choose a CSV file, and add up to 500 songs at once. The page shows the format and has a template. A review comes first: every song is *New*, *Possible duplicate*, *Duplicate* or *Needs fixing*, with the reason; songs can be corrected, ticked, filtered and taken out of the list there. Reached from **Bulk upload** in the Songbook and from **+**.
- The review looks wider for duplicates than adding one song does: other spellings and spacings, the same title by another artist, a film name after a dash.
- The server checks everything again when saving. A song somebody added in the meantime is left out and shown, and the same upload sent twice adds nothing twice. The activity log gets one line per upload.

### Changed

- **+** has a third entry, *Upload many songs*.

### Not verified

- Files were made by tests and by hand in the documented formats, not saved from Excel or Google Sheets on a real machine.
- Not tried on a real phone; the screens were checked in a browser at phone width.

### Added (chord shapes; 2026-12-27)

Asked for by the owner. No migration, no new dependency, no call to any other site.

- **Chord shapes for guitar and keys** in the play view (BR-18.14, [ADR-0028](docs/adr/0028-chord-shapes.md)): tap a chord to see how it is played, or switch **Shapes** on to see all chords of the sheet, beside it on a wide screen and in a row above it on a phone. They are worked out from the chord names, so every sheet already stored has them, and they change with *Transpose*. Up to three guitar shapes per chord, the usual one first.
- **Keys with a capo** (BR-18.16): a sheet with a capo is shown as typed. With *Keys* chosen, the switch **As it sounds** moves it up by the capo for a keyboard that plays along; it is off until a member turns it on, for each song.

### Fixed

- **Chords such as `C6/9`, `C7(b9)`, `Cm(maj7)`, `Cø`, `B♭` or `G*` were not read as chords** (BR-18.15). A line that held one was shown as words and stayed in the old key when the sheet was transposed. It is now shown and moved like every line of chords. Stored sheets are not changed; such lines look different (stronger) from now on.
- A guitar tab without bar lines (`E--0--2--3--`) was taken for a line of chords, and its string names moved when transposing. It is now left as typed.
- A chord line pasted from a web page with no-break spaces between the chords is now transposed as well.

### Changed

- **Transposed chords get the names in common use** (BR-18.10): `F#` except in keys that have a `Gb`, `D/F#` and `A/C#` instead of `D/Gb` and `A/Db`, `G#dim` before `Am`, and G# minor instead of Ab minor. A sheet without a key is named for the key its chords fit best. Sheets that are not transposed look as before.
- **A sheet with a capo whose key is the one the song sounds in** (F#m, capo 2, chords typed as Em…) was transposed with the names of a wrong key, `Gbm` instead of `F#m`. The app now works out from the chords which key was noted.
- On screens from 1024 px the shapes are on until a member switches **Shapes** off.

### Not verified

- The shapes are checked by rule (right notes, right bass, within reach of a hand). A guitarist has not yet gone through the rarer ones.
- The new reading was compared with the old one on generated lines, not on the band's own sheets.

### Added (event tools, song length, chord sheets for phones, activity page; 2026-12-25)

Asked for by the owner after a review of the product and of comparable band tools. One migration (`0010`), additive.

- **An app icon.** The site can be kept on a phone's home screen with its own icon (the pixel guitar) and then opens full screen, on Home (BR-15.1, [ADR-0026](docs/adr/0026-installable-web-app.md)). A manifest and four icon files in the new `public/` folder; no service worker, so a connection is still needed.
- **Copy setlist, Share, Add to calendar** on every event (BR-06.7): the setlist as plain text for the group chat, the same through a phone's share sheet, and the event as a calendar file (`/api/events/[id]/calendar`, members only, entered as one hour). The app itself sends nothing anywhere.
- **Start an event from an earlier setlist or from one of your own playlists** (BR-06.6): the create form has *Start the setlist from*; an event has *Use this setlist again* and a playlist *Create an event from this playlist*. Songs, order, keys and plan notes are copied; votes, what was played and a playlist's private notes are not; archived songs are left out. Somebody else's playlist is answered like one that does not exist.
- **Song length** (BR-03.13): an optional *Length* on every song, typed as `3:45`. Shown on the song, on setlist rows and in the Songbook CSV. An online result that knows the recording's length prefills it.
- **Length of a set** (BR-07.8): the event page shows "8 songs · 34 min", or "over 34 min" while some songs have no length. A playlist shows the same.
- **Fit to the song** (BR-18.12): in the play view a song with a length offers *Fit to 3:45*; the page then scrolls at the pace that reaches the end of the sheet when the song ends.
- **Wrap lines** (BR-18.11, [ADR-0025](docs/adr/0025-wrapped-sheets-and-chordpro.md)): the play view can break lines at the edge of the screen and keeps every chord over the place it was typed above. On by default on a phone, off on a wide screen, remembered on the device. Tablature is never wrapped. No stored sheet changes.
- **ChordPro** (BR-18.13): a sheet with chords inside the words, `[Am]Hello [G]world`, can be pasted as it is; the common directives become headings and labels, and a stated key, capo and tempo fill the editor's fields while they are empty. Still no library.
- **Activity page for admins** (BR-13.1, [ADR-0027](docs/adr/0027-activity-page-for-admins.md)): *Activity* lists every change to the band's data, newest first, with tabs for songs, events, votes, members and settings. It reads the log that has been written since the first release, so the history is there from day one. Members cannot open it. This replaces the feed on Home that was planned for Phase 2.
- **Online search says why it is not working** (BR-14.8): instead of "unavailable" the add-song screen names the reason (no answer in time, a certificate the network presents that the app does not trust, address not found, the service busy or limiting requests, paused after two failures…) and shows the failure's technical code.

### Changed

- **Backup format version 5:** songs carry `durationSeconds`. Version 1 to 4 files still restore; their songs come back without a length.
- The Songbook CSV has a new last column, *Length*, written as `0:03:45` so that a spreadsheet reads it as a length of time. The columns that were there keep their places.
- On phones the play view now wraps lines until a member switches *Wrap lines* off.

### Migration

- **`0010_song_length`** adds the optional column `songs.duration_seconds` and a range check. No row is rewritten: every existing song keeps all its values and has no length until a member adds one. The previous release keeps working on the migrated database. Run `npm run db:migrate` (the pipeline does it before deploying); taking a JSON export first is good practice, not a requirement of this migration.
- Nothing else in the database changed. The activity page, the event tools and the chord sheet changes use what was already stored.

### Not verified

- The calendar file was checked against the format's rules by tests, not by importing it into Outlook, Google Calendar or a phone.
- Installing the app was not tried on an Android phone or an iPhone.
- *Copy setlist* was seen copying only through its fallback (the browser used for the check refuses clipboard access, so it showed the text to select); *Share* was not seen at all, because it appears only on a touch device that has a share sheet.
- No live MusicBrainz call was made (as before, [ADR-0017](docs/adr/0017-musicbrainz-search-in-mvp.md)): the recording length it is expected to send has not been seen in a real answer.

### Added (personal playlists)
- **Playlists** (FR-19, [ADR-0024](docs/adr/0024-personal-playlists.md)): every member can keep their own ordered lists of Songbook songs, for practice or their own gigs. Only the member who made a playlist sees it, an admin included. Songs are referenced, not copied; a playlist never changes a song's play numbers. Up to 30 playlists per member and 200 songs each; a note per song; reorder, rename, delete.
- **Play through a playlist:** *Sheet* on a playlist row and **Play through** open the play view with previous and next, as for a setlist.
- *Playlists* is in the account links; a song's page has *Your playlists* to add the song to one.
- **Migration `0009`** creates two tables and changes nothing that exists. Run `npm run db:migrate` (the pipeline does it before deploying).
- **Backup format version 4:** the JSON export now contains every member's playlists, so keep the file private. Version 1 to 3 files still restore.

### Changed (help page)
- **The Help page is rewritten for someone opening the site for the first time**: what the site is for, then short numbered steps by situation (join, find a song, add a song, plan a jam, play through the setlist, note what was played, keep a playlist). The admin tasks and a short "if something goes wrong" table are at the end. Same file as before (`docs/guides/usage.md`).

### Changed (after the usability review, 2026-12-13)
- **Guides for a Mac.** The development, deployment and publishing guides give the Mac form of every command that differs from PowerShell, and say what stays behind when the project moves to another machine. The Mac forms have not been run on a Mac yet.
- **Chords stay in reach while recording.** The Record view of an event now shows each song's Sheet, Chords and Lyrics links, as the Plan view does. An event opens in Record once its start time has passed, which is when the band is playing.
- **Songbook and Home rows open the band's own sheet.** A song with a chord sheet in the app shows **Sheet** where the Chords or Find chords link was; a song with only a sheet no longer offers a search that finds nothing useful. The chords link stays on the song's page.
- **Transpose in the play view** (BR-18.10): move every chord of a sheet up or down by semitones; chords stay above their words and the key shown moves with them. Remembered per song on the device; the saved sheet is not changed.
- **Step through the setlist while playing** (BR-18.9). A sheet opened from a setlist row shows its place ("3 of 8") with previous and next (also the left and right arrow keys), and closes back to the event. A song without a sheet keeps its place and offers its chords link.
- **Events have three statuses: Upcoming, Done, Cancelled** ([ADR-0023](docs/adr/0023-three-event-statuses.md)). "Confirmed" is removed; migration `0008` turns stored `confirmed` events into upcoming ones. A backup exported earlier that contains a `confirmed` event is refused on restore.

### Added (help on the site)
- **Help page** at `/help` (BR-02.8): the member guide, shown on the site from the same file as in the repository, with a list of sections to jump to. Open to everyone, signed in or not; linked from the sign-in page, the sidebar and the account menu. Rendered by the project's own small Markdown reader (no library added), as text and elements only.
- The example sentences in the brainstorm and the specs no longer use real first names.

### Fixed (review before the first release, 2026-12-13)
- **After a restore, members other than the admin could never set a password**: the reset link failed with "Account not found" because a restored member has no stored password yet. The reset now creates it.
- **Removing a song from a setlist** read the song before taking the event's lock, so two people editing at once could delete a song that had just been recorded as played, or leave a gap in the order. It now works on what it sees under the lock.
- **The edit form could wipe a link saved elsewhere on the page**: after one save it kept re-posting the old field values. It now shows what the server holds after every save.
- **Pressing Enter on the "already have it?" prompt added the duplicate.** "Add anyway" is now only ever a deliberate press.
- A failed sign-in answers identically whether the account is unknown, deactivated or the password is wrong (one answer carried an extra empty field). A second sign-in limit per account (30 in 15 minutes) holds even where a visitor could forge their address; the address is now taken from headers the hosting platform sets.
- Tidying a pasted chord sheet took over a second on 60,000 characters of padding; it is linear now.
- A cancelled event's setlist is really frozen (change, reorder and remove are refused), and an archived event's status cannot be changed until it is restored.
- Times typed in a zone west of UTC on the night clocks change were stored an hour early; skipped times now move forward and repeated times take the later one, in every zone.
- Restore checks the file like any other input (links must be `http(s)`, keys and the time zone valid). The export reads all tables as of one moment, so it cannot contain a setlist entry whose song is missing.
- Deactivating a member revokes the unused invitations and reset links that member created. Two invitations created at the same instant can no longer exceed the member limit. Two people choosing the same login ID at the same instant get the normal "already taken" message.
- Smaller: play-view controls work when the browser blocks storage; "Searching online…" no longer sticks; a page number past the end goes back to page 1; `https:example.com` is refused as a link; titles made only of punctuation are checked for duplicates; the last key of a song played twice in one event is the same on the list and on the song page; the sheet editor counts length as the server does; a NUL character in a field no longer causes an error.

### Changed (hardening for a hosted deployment)
- **`APP_URL` is required in production** (the app refuses to start without it) and **`SETUP_TOKEN` is required for `/setup`** there: without it the page says *Setup is locked*. Local development is unchanged.
- `npm run db:seed` (demo data) refuses to run while `DATABASE_URL` is set, so demo members cannot land in a real database.
- `engines.node` is `>=22.13.0 <23`: production runs the Node version CI tests.
- Pipeline: the deploy step no longer sends git author information to Vercel. Renovate: one option of uncertain validity removed.
- The usage guide is now a **member guide** written for bandmates, and the publishing and deployment guides were corrected against the code.

### Added (chord sheets, stage 1)
- **Chord sheets** ([FR-18](docs/spec/01-functional-requirements.md#fr-18-chord-sheets--mvp-stage-1), [ADR-0022](docs/adr/0022-in-app-chord-sheets.md)): a song can hold its chords as plain text typed or pasted into the app, with optional key, capo, tempo and a note above. `# Name` starts a part of a medley, `[Chorus]` labels a section, chord-only lines are shown stronger. One sheet per song; any member can edit; visible to the band only.
- **Editor** with a live preview, and a **play view** without the app frame: auto-scroll at ten speeds (also the Space key), eight text sizes, back to top, screen kept awake while scrolling. Speed per song and text size are remembered on the device.
- **Chord sheet** button on the song page and **Sheet** on setlist rows.
- No library was added: the parser, renderer and scroll are the project's own code on standard browser features.
- **Migration `0007`** adds the table `song_sheets` (additive; safe with the previous release). **Export format version 3** includes chord sheets, so keep export files private; `db:restore` still reads versions 1 and 2.

### Added (starter songbook)
- **Starter songbook** (BR-03.12): 65 songs from the band's jam and party lists, each once, with chords links, keys and playing notes; medleys are one entry each, tagged `medley`. An admin adds it under **Settings → Starter songbook**; `npm run db:seed:songs` does the same for every band in a database (production included). Songs a band already has are skipped; repeating it adds nothing. New operation `songs.addStarter` (admin). No migration.

### Changed (sign-in, profiles, Songbook: owner requests of 2026-12-13)
- **Sign in with a login ID** such as `john.doe`; the **email is now optional** ([ADR-0020](docs/adr/0020-login-id-and-optional-email.md), BR-01.8). One field takes either. Setup and joining ask for a login ID; the profile has *Sign-in details* to change it and to add or remove the email. Existing members got a login ID from their email (the part before the "@") and keep signing in with either.
- **Member profile**: a picture chosen from twelve built-in pixel drawings (guitar, bass, drums, microphone, keys, …) or initials, **instruments** and a short **bio**, shown on the Members page (BR-02.7). Admins also see each member's login ID there.
- **Song status removed** ([ADR-0021](docs/adr/0021-remove-song-status.md)): no New / Learning / Ready, no status tabs, no event readiness count. Rows show how often and when a song was played. Home's *Learning* list is now *Recently added*.
- **Find chords** searches Ultimate Guitar for the **song name only**, chords only; the song page adds a second search with the first-named artist for common titles (BR-03.9). Before, the whole artist text was included, which found wrong songs or nothing.
- **Quick add**: paste the address of an Ultimate Guitar song page on *Add song*; name and artist are read from the address itself (nothing is fetched) and prefill the form (BR-03.10).
- **Lyrics link** on every song beside the chords link, with **Find lyrics** (a web search) while none is saved (BR-03.11). Chords and lyrics links are saved from the song page one at a time.
- **Migrations `0005` and `0006`.** `0005` adds login IDs (filled for existing members), profile fields and the lyrics link. `0006` **deletes the stored song status**. They are *not* compatible with the previous release (it reads the removed column), so apply them together with this release; take an export first if the old status values matter. Run `npm run db:migrate` on a local database (stop the dev server first).
- **Export format version 2** (login ID, optional email, profile; no song status; lyrics link). `db:restore` still reads version 1 files and prints the login ID to sign in with.

### Added (ready for GitHub: CI/CD and dependency automation)
- **Pipeline** (`.github/workflows/ci.yml`, [ADR-0019](docs/adr/0019-ci-cd-and-dependency-automation.md)): on every pull request the gates of `npm run verify`, a smoke test of the production build against a real PostgreSQL, and a dependency audit with signature verification. On `main`, after those pass: migrations on the production database, deployment to Vercel, health check of the live site. Deployment stays off until the owner sets the repository variable `DEPLOY_ENABLED`.
- **Renovate** (`renovate.json`): weekly dependency pull requests; minor and patch updates of stable packages merge by themselves when the checks pass. Every npm release waits seven days first; majors, 0.x minors, `better-auth` and lock file maintenance wait for a person. Amends ADR-0018 ("not auto-updating").
- `vercel.json` switches off Vercel's own Git deployments so the pipeline is the only way to production. `.gitattributes` keeps line endings identical on Windows and CI.
- [Publishing guide](docs/guides/publishing.md): zip, first commit, repository settings, Vercel and Neon, Renovate, day-to-day flow, what to do when a job fails. `SECURITY.md` and a pull request template.
- **Operations change:** with the pipeline on, migrations are applied by the deploy job, not by hand. No application code, schema or behaviour changed; no migration.

### Changed (moving through songs)
- Song page: **previous / next** through the list the song was opened from (a Songbook page with its filters, an event's setlist, Home), with *n of m*, the left and right arrow keys, and a back link to that exact list. Remembered per browser tab (`components/layout/trail.tsx`); nothing is stored on the server.
- Song rows (Songbook, Home) now carry **Chords** / **Find chords**, a listen link, and on the Songbook a one-tap **add to the next event** (a tick when the song is already in that setlist). The Songbook list query returns the three song links for this; no migration.
- Phones: the **+** button is docked at the end of the bottom bar instead of floating over the list, where it covered row controls.
- `/` focuses the Songbook search.

### Fixed (development)
- Editing a service file while `npm run dev` runs no longer breaks every page with "Operation already registered": in development a repeated registration replaces the old one. Tests and production still refuse duplicates.

### Added (chords, demo data)
- **Find chords**: a song without a chords link gets a link to a search for it on Ultimate Guitar (song page and every setlist row), and the song page has a one-field **Chords link** form to save the page that was found. A plain link built in `src/lib/music/chords.ts`; the app fetches nothing from that site (ADR-0009).
- `npm run db:seed`: demo members, songs, events, votes and play history for a local look at the app (see the development guide). Dummy sign-ins go to `.data/demo-accounts.json`.

### Fixed (online song search)
- A contact that is an address of the computer itself (`http://localhost…`, `127.0.0.1`) is now refused with an explanation instead of being accepted as a way to reach the owner (ADR-0017).
- Documented why online search is unavailable on networks that inspect HTTPS (the app keeps working without it); no code change and no certificate trust is added.

### Changed (UI pass: a quieter, more usable interface)
- New visual language ([spec 03](docs/spec/03-screens-and-ux.md#visual-language)): one ink colour, hairline lists instead of boxed cards, status as a coloured dot plus its name, small section labels, light and dark. No behaviour, data or operation changed; no migration.
- Frame: the **band name** is always shown; on desktop a slim header carries a **Next: …** chip to the next event and the **New** button (both were in the spec, not built). The "+" and account menus now close on Escape, on an outside click and after choosing an item (they used to stay open over the next page).
- Event page: the setlist comes first and a row is about a third of its former height (votes, links, reorder and one button for key / notes / remove on a single line; two on a phone). **Add song** opens the search under the list and stays open for the next song. Plan / Record are tabs.
- Record mode: one tap on Planned / Played / Skipped saves; key played and notes appear once a song is played or skipped.
- Votes: thumbs-up / thumbs-down buttons show the totals and your choice; a chip per member shows theirs.
- Song page: status is a segmented control (it was shown twice plus "Mark …" buttons), a facts strip (key, times played, last played, added by), "Add to an event" on one line.
- Songbook: filters apply as soon as they change (no **Apply**), with a count of filters in use; rows show key and status at the right and keep the play history readable on a phone. Events list leads with the date.
- Asking first (spec 03, principle 3): archive, deactivate, revoke a link, remove from a setlist and "complete and skip remaining songs" now confirm in place; they used to act at once.
- Forms mark optional fields; add-song keeps everything but title and artist behind **More details**.
- Loading skeleton, a not-found page inside the app frame and a retry screen for unexpected errors.

### Changed (ADR conformance)
- Lint: the framework-free rule of ADR-0007 now also covers `setlist.ts`, `performance.ts`, `plays.ts`, `stats.ts`, `online-search.ts`, `ops.ts` and `schema.ts`; a new rule keeps Server Actions away from the database layer and UI components (ADR-0015 confirmation, which was missing).
- ADR-0013 gained implementation notes, including the open deviation that `@dnd-kit` is not used.

### Added (M6 Home, settings, export)
- Home: next event with readiness and **Open setlist**, *Needs wrap-up* for past events not yet completed, *Learning* (up to 8), *Recently played* (last 8), quick actions; empty states for a new band.
- Settings (admin): band name, time zone and member limit; archived songs and events with **Restore**; **Export** as JSON (everything, versioned, no passwords or tokens) and CSV (Songbook, performances; spreadsheet formulas neutralised).
- `npm run db:restore -- export.json`: loads an export into an empty database (all ids kept, one transaction, refuses a non-empty database); the first admin's password comes from `RESTORE_ADMIN_PASSWORD`, other members get reset links.
- Activity log now also records votes, setlist edits and reorders, member joins/role changes/deactivation, band settings and export downloads.
- No migration in this milestone.

### Changed (M6)
- ADR-0016: vote changes are now written to the activity log (reverses the M4 note).
- Export includes member emails and the active flag (BR-12.1) so a restore can sign people in again.

### Added (M5 performance and history)
- Record mode on every event (default once its date has passed): per song Planned / Played / Skipped, key played (starts as the planned key; both are kept) and performance notes; corrections any time. "Add a song that wasn't planned" adds an impromptu song as played, flagged *Not planned*.
- Song page: play history with times played, last played date and key, keys used, longest gap and a newest-first list linking to each event. Everything is derived, nothing stored; cancelled events never count.
- Songbook: rows show times played and last play; filters *Not played in 30 / 90 / 180 days* and *Never played*; sorts *Most played* and *Least recently played*.
- "Played before" on setlists now ignores cancelled events.
- No migration in this milestone.

### Changed (M5)
- Test runner hook timeout raised to 60 s; the coverage gate now also covers the setlist, performance, plays and stats modules.

### Added (M4 events, setlists and votes)
- Events (rehearsal, jam, gig, private, other) with date in the band time zone, venue, description and status Planning → Confirmed → Completed / Cancelled; Upcoming and Past lists with paging, readiness (for example "8/12 ready") and empty states; admin archive and restore.
- Setlists: add songs from the Songbook, online results or by hand (a new song and its setlist entry are created together), insert at a position, reorder by drag-and-drop or ▲▼ buttons, planned key (defaults to the song's preferred key) and notes, remove while still planned, "played before" / "new to stage", and Chords / YouTube / Spotify buttons on each row. "Add to an event" on the song page.
- Votes: each member sets, changes or clears their own Interested / Not interested on a planned song; everyone sees every active member's vote and totals. Informational only; closed once the event is completed or cancelled or the song is played or skipped.
- Completing an event can mark the remaining planned songs as skipped.
- Migration `0004_events_setlists_votes` (events, setlist_items, setlist_item_votes). **Run `npm run db:migrate` after updating.**

### Added (M3 online song search)
- Unified add-song screen: Songbook matches first, MusicBrainz results after, "Add manually" always available; picking a result only prefills the form (nothing saved until confirmed) and keeps the MusicBrainz id as a reference.
- Server-side MusicBrainz adapter behind the `SongMetadataProvider` interface: identifying User-Agent, 1 request per second, 3 s timeout, one retry, 60 s circuit breaker, 10 searches per member per minute, 7-day database cache, up to 8 collapsed results, "In Songbook" labelling.
- MusicBrainz contact from `MUSICBRAINZ_CONTACT` or, when unset, entered by an admin on the new **Settings** page; online search stays off (with a clear message) until a real contact exists. Placeholder values are ignored. New optional `MUSICBRAINZ_BASE_URL` for a mirror.
- The first-run time zone is pre-filled from the browser (Q-3 default).
- Migration `0003_metadata_cache_and_settings` (metadata_cache, app_settings). **Run `npm run db:migrate` after updating.**
- No live MusicBrainz call was made during development; see ADR-0017 for the supervised check still to do.

### Added (M2 Songbook)
- Songbook: add (title only is enough), edit, status New → Learning → Ready, admin archive and restore, search by title or artist (case- and accent-insensitive, multi-word), filters by status, genre and tag, sorting, paging, empty states.
- Duplicate guard: likely duplicates (including archived songs and "(Live)" / "- remastered" variants) are shown before adding, with *Use existing* or *Add anyway*.
- Link validation (http/https only), preferred key list, up to 10 tags.
- Activity recording for song changes in the same transaction (FR-13 groundwork); the feed UI stays Phase 2.
- Migration `0002_songs_and_activity` (songs, activity_events). **Run `npm run db:migrate` after updating.**
- The authorisation matrix test now covers every operation of every feature.

### Changed (M2)
- Song lists use offset paging and the sorts *Recently added* and *Title*; play-history filters and sorts move to M5.

### Added (M1 auth and members)
- First-run `/setup` (optional `SETUP_TOKEN`), email + password sign-in with 30-day sliding sessions, sign-out, `/no-access` for deactivated members, redirect back to the requested page after sign-in.
- Admin-issued single-use invite and password-reset links (7 days, token hash only, shown once, revocable); member list, promote/demote, deactivate/reactivate (ends sessions, keeps records), last-admin and member-limit rules; profile (name, password).
- Database-backed throttling (`rate_limits`): sign-in per account + client, link redemption per client.
- Authorisation: `lib/authz`, per-operation role registry and a matrix test over every operation; request guards and a Next.js proxy for optimistic redirects.
- Migration `0001_auth_and_members` (user, session, account, verification, rate_limits, band_members, invitations). **Run `npm run db:migrate` after updating.**
- `BETTER_AUTH_SECRET` is now required in production (32+ characters).

### Security
- Dependency vetting (ADR-0018): `.npmrc` with `ignore-scripts`, `npm run deps:check` lockfile gate in `verify`, nested vulnerable `esbuild` pinned via `overrides`; `npm audit` reports 0 vulnerabilities; Node requirement raised to 22.13+ (a dependency requires it).

### Added (M0 scaffold)
- Next.js 16 + React 19 + TypeScript (strict) app with Tailwind v4 and a shadcn/ui-style base; navigation shell (Home · Songbook · Events) with mobile bottom bar, desktop sidebar and "+" quick actions; placeholder pages with empty states.
- PostgreSQL via Drizzle ORM: first schema (`bands`) and migration `0000_init_bands`; standard `pg` driver for production, embedded PGlite for development and tests; `npm run db:generate` / `db:migrate`.
- Validated server environment (`src/config/env.ts`) incl. `MUSIC_SEARCH_PROVIDER`, `MUSICBRAINZ_CONTACT`, `ALLOW_EMBEDDED_DB`.
- Shared foundations: `ActionResult`/`DomainError`, injectable `Clock`, operation registry, `/api/health`.
- Tooling: ESLint with architecture import rules (ADR-0007), Prettier, Vitest + PGlite test harness with a 90 % coverage gate, Markdown link/anchor checker, `npm run verify`.
- Security headers (framing, referrer, permissions, base CSP directives).

### Changed (spec v0.3)
- Product and repository named **ChordBase Hub** (`chordbase-hub`).
- Removed the central Suggestions section, suggestion statuses and comments. Votes now live **only on songs in an event setlist**, are chosen by members there, and are **view only** (ADR-0016). FR-05 withdrawn.
- Removed the rehearsal view (FR-11 withdrawn); chord/video links and notes appear on every setlist row.
- MusicBrainz song search moved from Phase 2 into the **MVP** as milestone M3 (FR-14, ADR-0017); added `metadata_cache`, `external_source/external_id`, NFR-21 and provider tests.
- Navigation reduced to Home · Songbook · Events.

### Added
- Specification v0.2: overview/scope, functional and non-functional requirements, screens and UX, data model, operation contracts, test strategy, roadmap and traceability (`docs/spec/`).
- Architecture decision records ADR-0001…0015 in MADR format (`docs/adr/`).
- Technical design and guides: deployment, usage, development, adding a feature (`docs/`).
- Repository standards: `README.md`, `CONTRIBUTING.md`, `.editorconfig`, `.gitignore`, `.env.example`.
