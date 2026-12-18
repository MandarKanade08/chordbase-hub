# 01 — Functional Requirements

Status: Draft v0.3. Priorities: **MVP** (Phase 1), **P2** (Phase 2), **P3** (Phase 3). Retired ids (FR-05, FR-11) are never reused.
Each requirement has user stories (US), business rules (BR) and testable acceptance criteria (AC, Given/When/Then, abbreviated).
Screens are in [03-screens-and-ux](03-screens-and-ux.md); data in [04-data-model](04-data-model.md); operations in [05-api-contracts](05-api-contracts.md).

## Summary

| ID | Requirement | Priority |
|---|---|---|
| FR-01 | Authentication and first-run setup | MVP |
| FR-02 | Members and invitations | MVP |
| FR-03 | Songbook | MVP |
| FR-04 | Event song votes (view only) | MVP |
| FR-05 | ~~Suggestion comments~~ — withdrawn |
| FR-06 | Events | MVP |
| FR-07 | Setlists | MVP |
| FR-08 | Performance tracking | MVP |
| FR-09 | Song history and derived stats | MVP |
| FR-10 | Home page | MVP |
| FR-11 | ~~Rehearsal view~~ — withdrawn |
| FR-12 | Band settings, archive/restore, data export | MVP |
| FR-13 | Activity recording | MVP (recording) / P2 (feed UI) |
| FR-14 | Song search and external metadata (MusicBrainz) | **MVP** |
| FR-15 | PWA and offline setlist | P2 |
| FR-16 | Advanced Songbook filters and sorting | P2 (basic ones MVP, see FR-03) |
| FR-17 | AI metadata and setlist recommendations | P3 |
| FR-18 | Chord sheets: editor and play view with auto-scroll | **MVP** (stage 1 built; stages 2–3 planned) |

## Cross-cutting rules (apply to every FR)

| ID | Rule |
|---|---|
| X-1 | Every read and write is authorised on the server: the caller must be a member of the band that owns the record. The band is derived from the session, **never** from client input. |
| X-2 | Every mutable record stores `created_by`, `created_at`, `updated_by`, `updated_at` where applicable. |
| X-3 | No hard deletes of songs or events, or of setlist items that carry history. Use archive/cancel/skip. Votes on a still-planned item go away with the item (see FR-04). |
| X-4 | Only the song title is mandatory when creating a song. |
| X-5 | Changes are saved immediately or via one obvious Save action. No multi-step wizards. |
| X-6 | Concurrent edits: last write wins per field-set, except setlist ordering which is transactional ([ADR-0014](../adr/0014-setlist-ordering.md)). |
| X-7 | All text input is validated server-side (Zod), length-limited, and rendered escaped. URLs must be `http(s)`. |
| X-8 | Every list screen has an empty state that tells the user the next action. No blank pages. |
| X-9 | Dates are stored in UTC and displayed in the band's time zone (band setting, default from first admin's browser). |

---

## FR-01 Authentication and first-run setup — MVP

**US-01.1** As the first person, I create the band and become its admin.
**US-01.2** As a member, I sign in with my login ID (or my email, if I gave one) and password and stay signed in.
**US-01.3** As a member, I sign out.
**US-01.4** As a member who forgot a password, I get a reset link from the admin.

**BR**
- BR-01.1 `/setup` is available **only while no user exists**. It creates the first user, the band, and the admin membership atomically. If env `SETUP_TOKEN` is set, it must be supplied. On a hosted deployment (production mode on a real database) `SETUP_TOKEN` is mandatory: without it `/setup` shows *Setup is locked* and creates nothing, so nobody can claim the band before its owner does.
- BR-01.2 Sign-up is otherwise possible only through a valid invitation (FR-02).
- BR-01.3 Passwords: minimum 10 characters, hashed by the auth library; never logged or returned.
- BR-01.4 Sessions persist (30 days, sliding). Sign-out invalidates the session server-side.
- BR-01.5 Sign-in is rate-limited: 5 attempts per account and client address in 15 minutes, and 30 per account in 15 minutes whatever the address (the address comes from the hosting platform; where a visitor could forge it, the second limit still holds). The answer to a failed sign-in is identical, field for field, whether the account is unknown, deactivated or the password is wrong.
- BR-01.6 After sign-in the user lands on Home, never a blank page. Unauthenticated access to any app route redirects to `/login` and returns to the original URL afterwards.
- BR-01.7 A user who is not a member of the band (or whose membership is deactivated) sees "You don't have access" and no band data.
- BR-01.8 **Login ID; email optional** ([ADR-0020](../adr/0020-login-id-and-optional-email.md)). Every account has a **login ID**, unique in the installation: 3–30 characters; letters, digits, dot, hyphen, underscore; starts and ends with a letter or digit; never an "@". Capital letters do not matter (stored lower case). The **email is optional** and unique when given. Sign-in takes one field, *Login ID or email*: text with an "@" is looked up as an email, anything else as a login ID; both lead to the same account and share one attempt counter (BR-01.5). A member chooses the login ID at setup or when joining and can change it, and add, change or remove the email, on their profile; they stay signed in. Nothing is ever sent to the email address. When Google sign-in is added later, an email becomes mandatory for the members who use it (the Google account is matched by email).

**AC**
- AC-01.1 Given an empty database, when `/setup` is submitted with valid data, then one user, one band and one admin membership exist; `/setup` now returns 404.
- AC-01.2 Given at least one user, `/setup` returns 404 and cannot create anything.
- AC-01.3 Given wrong credentials, sign-in fails with a generic error that does not reveal whether the login ID or email exists.
- AC-01.4 Given a deactivated member with a valid session, any request is rejected as unauthorised.
- AC-01.5 Given no session, a direct request to any server action returns an `UNAUTHENTICATED` error and changes nothing.
- AC-01.6 Given a member with login ID `john.doe` and email `john@example.com`, signing in with `John.Doe`, `john.doe` or `john@example.com` and the right password succeeds; five failed attempts spread over the three spellings block the sixth.
- AC-01.7 Given a member who joined without an email, sign-in with the login ID succeeds; the member list, the profile and the export show no email for them.
- AC-01.8 Given a login ID or email that another account has, choosing it (setup, join, profile) is refused with a field error and changes nothing.

## FR-02 Members and invitations — MVP

**US-02.1** As admin, I generate an invite link for a new member and share it myself (WhatsApp etc.).
**US-02.2** As an invitee, I open the link, choose name and password, and join as Member.
**US-02.3** As admin, I generate a password-reset link for a member.
**US-02.4** As admin, I deactivate/reactivate a member and promote/demote another admin.
**US-02.5** As a member, I edit my display name, picture, instruments and a short bio, change my login ID and email, and change my password.
**US-02.6** As a member, I see the list of band members.

**BR**
- BR-02.1 An invite is single-use, expires in 7 days, shows once at creation, and only its hash is stored. The admin may revoke pending invites.
- BR-02.2 Invite creation is blocked when active members + pending invites would exceed the **band member limit** (setting, default 8; protects free-tier assumptions).
- BR-02.3 The email in an invite is optional; if given, sign-up must use it (and then cannot leave the email empty).
- BR-02.4 Deactivating a member keeps all their records (`created_by` stays valid). Deactivated members cannot sign in, and the invitations and reset links they created that are still unused are revoked.
- BR-02.5 The band must always have at least one active admin; demoting/deactivating the last admin is rejected.
- BR-02.6 Reset links follow the same rules as invites (single-use, expiring, hash stored). The reset page shows the member's login ID, so someone who forgot both can sign in afterwards.
- BR-02.7 **Profile.** A member sets how the band sees them: display name; a **picture** chosen from the built-in set of pixel drawings (guitar, drums, microphone, …) or none, in which case their initials are shown; **instruments** (free text, up to 80 characters, e.g. "Lead guitar, vocals"); a **bio** (up to 500 characters). All but the name are optional and can be cleared. Every member sees these on the Members page; the picture also appears wherever the member's circle is shown. Login ID and email are visible to admins only. Pictures are part of the app: nothing is uploaded and nothing is loaded from another site (NFR-13). Photo upload and emoji are possible later additions.
- BR-02.8 **Help.** The member guide (`docs/guides/usage.md`) is shown on the site at `/help`: the same file, read when the site is built, so there is one guide. Anyone can open it, signed in or not (it explains joining and signing in, and holds no band data). It is linked from the sign-in page and from the account links (sidebar, account menu). It is rendered by the project's own small Markdown reader as text and elements, never as raw HTML; a link in it is followed only if it points to a place on the page, a page of the app, or an `https` address.

**AC**
- AC-02.1 Given a valid unused invite, when the invitee registers, then a user and a Member membership exist and the invite cannot be reused.
- AC-02.2 Given an expired, used or revoked invite, registration is refused with a clear message.
- AC-02.3 Given a Member, creating an invite or deactivating a member returns `FORBIDDEN`.
- AC-02.4 Given one admin, demoting or deactivating that admin is rejected.
- AC-02.5 Given active members + pending invites = limit, creating another invite is rejected with the limit explained.
- AC-02.6 Given a member saves picture "drums", instruments and a bio, then every member sees them on the Members page; saving the form with those fields empty clears them. A picture that is not in the built-in set is refused.
- AC-02.7 Given a Member, the member list contains no login IDs and no emails; for an Admin it contains both.
- AC-02.8 Given nobody is signed in, `/help` shows the whole member guide; every link in its "On this page" list jumps to its section; no markup characters of the source are left showing.

## FR-03 Songbook — MVP

**US-03.1** As a member, I add a song with just a title.
**US-03.2** As a member, I search the Songbook by title or artist.
**US-03.3** As a member, I edit song details.
**US-03.4** As a member, I open a song and see links (chords, lyrics, YouTube, Spotify), how often it was played and its play history.
**US-03.7** As a member, I add a song quickly by pasting the address of its chords page.
**US-03.8** As a member, I find chords or lyrics for a song that has no link yet, and save the page I found.
**US-03.9** As admin, I fill a new Songbook with the starter list in one step instead of typing every song.
**US-03.5** As admin, I archive and restore songs.
**US-03.6** As a member, I find songs we have not played in 3 months, or have never played.

**Fields** (title mandatory, everything else optional): title, artist, chords URL, YouTube URL, Spotify URL, genre, tags (free text, multiple), preferred key, status, notes.
**Derived (never manually edited):** added by, date added, last updated, times played, last played date, last played key ([FR-09](#fr-09-song-history-and-derived-stats--mvp)).

**BR**
- BR-03.1 **Duplicate guard.** On add, the server compares the *normalised* title and artist ([normalisation rules](04-data-model.md#normalisation)) with existing non-archived and archived songs of the band. If a likely duplicate exists the UI shows it with "Use existing" and "Add anyway (different version)". Adding anyway is allowed (covers/arrangements). There is no unique DB constraint on title/artist.
- BR-03.2 Any member can add and edit. Only admin can archive/restore. Archived songs are hidden from default lists and pickers but remain in history and are searchable via "Include archived".
- BR-03.3 Songs archived while in a future event's setlist stay on that setlist (flagged "archived") until removed.
- BR-03.4 *(retired, [ADR-0021](../adr/0021-remove-song-status.md))* Songs no longer have a New / Learning / Ready status. What a list shows about a song instead is how often and when it was played ([FR-09](#fr-09-song-history-and-derived-stats--mvp)): "Played 4×, last 21 Nov" or "Not played yet". Archive stays separate (`archived_at`).
- BR-03.5 Basic MVP filters: text search; genre; tag; "never played"; "not played in N days" (30/90/180); sort by recently added, most played, least recently played, title A–Z.
- BR-03.6 Search is case- and accent-insensitive and matches substrings of title and artist.
- BR-03.7 The add-song form is the unified search of [FR-14](#fr-14-song-search-and-external-metadata-musicbrainz--mvp): typing a title shows Songbook matches and MusicBrainz results before anything is saved; "Add manually" is always available.
- BR-03.8 **Saving a link from the song page.** While a song has no chords link (or no lyrics link), its page has a one-field form for it; saving changes that one link and nothing else about the song. Links are also editable in the full edit form.
- BR-03.9 **Find chords** (a song without a chords link). An ordinary link to a search on the chord site (Ultimate Guitar), opened by the member in a new tab; the app requests nothing from that site ([ADR-0009](../adr/0009-metadata-provider-interface.md): no scraping). The search uses the **song name only**, without notes in brackets such as "(Live)", limited to chords. Reason (checked 2026-12-13): the site often files a song under another artist than the Songbook has (a film soundtrack, one of several singers), so adding the artist finds nothing or, with a long credit, other songs by the people named. For names that many songs share, the song page offers a second link that adds **only the first-named artist**.
- BR-03.10 **Quick add from a chords link.** On *Add a song* a member can paste the address of a song page on the chord site. Title and artist are read from the text of the address itself (the site is not contacted); they and the address prefill the normal add form, where the member corrects them before saving. A collection such as "Misc Soundtrack" is not taken as the artist. Other addresses are refused with an explanation.
- BR-03.11 **Lyrics link.** A song has an optional lyrics link beside its chords link, shown wherever the chords link is (song page, setlist rows; on list rows once a link is saved). Without one, *Find lyrics* opens a web search for the song name plus "lyrics" in a new tab; the app requests nothing itself.
- BR-03.12 **Starter songbook.** The project carries one curated list of songs (name, artist where known, chords link, key, notes; each song once). An **admin** can add it to the band's Songbook in one step, under **Settings**, or the operator can run `npm run db:seed:songs`, which does the same for every band in the database as that band's first active admin. Only songs the band does not have yet are added, by the duplicate rule of BR-03.1 (archived songs count as present); it is all or nothing and leaves one line in the activity log. The list is public with the project, so it holds no names of people, no private documents and no lyrics. Nothing is added automatically: a band that never presses the button keeps an empty Songbook.

**AC**
- AC-03.1 Given a song "Perfect"/"Ed Sheeran" exists, when a member adds "perfect" / "ed sheeran" (or "Perfect (Live)"), then the duplicate prompt appears and no row is created until the member chooses.
- AC-03.2 Given the member chooses "Use existing", the flow continues with the existing song id and creates no new song row.
- AC-03.3 Given a title only, saving succeeds.
- AC-03.4 Given a Member, archiving a song returns `FORBIDDEN`; for Admin it sets `archived_at` and the song disappears from default lists.
- AC-03.5 Given a song last played 2026-11-21 and "today" 2026-12-09, the "not played in 30 days" filter excludes it and "not played in 15 days" includes it; a never-played song is included by both only if "never played" is also selected (never-played is its own filter).
- AC-03.6 Given a URL that is not `http(s)`, validation fails with a field error.
- AC-03.7 Given the address `https://tabs.ultimate-guitar.com/tab/eagles/hotel-california-chords-46190` is pasted into quick add, the form shows title "Hotel California", artist "Eagles" and that address as the chords link; nothing is saved and no request is made to that site until the member presses *Add song*, and then the duplicate guard applies as usual.
- AC-03.8 Given an address that is not a song page of the chord site, quick add explains that and prefills nothing.
- AC-03.9 Given "Kesariya" by "Pritam, Arijit Singh & Amitabh Bhattacharya" without a chords link, *Find chords* searches for `Kesariya` only (chords only), and the second link searches for `Kesariya Pritam`. A song without an artist has no second link.
- AC-03.10 Given a song page, saving an address in *Chords link* or *Lyrics link* changes only that link; an address that is not `http(s)` is refused.
- AC-03.11 Given an admin adds the starter songbook to a band that already has "Gerua" (in any spelling the duplicate rule matches, archived or not), every other song of the list is added once and "Gerua" is not added again; doing it a second time adds nothing. A Member gets `FORBIDDEN`.

## FR-04 Event song votes (view only) — MVP

Adding a song to an event's setlist is how a song is proposed ([FR-07](#fr-07-setlists--mvp)). Members can then register interest right there. Votes are **informational only** in this version.

**US-04.1** As a member, on an event's setlist I see, per song, each member's vote: interested, not interested, or not voted.
**US-04.2** As a member, I choose my own vote on a song in that setlist, and change or clear it.

**BR**
- BR-04.1 A vote belongs to a **setlist item** (a song in one event), not to the song itself. The same song in two events has independent votes.
- BR-04.2 **View only.** Votes never change item status, order, the song, Home, filters, sorting or any statistic. There are no thresholds, no accept/decline, no automatic actions, and no separate suggestions page.
- BR-04.3 Voting is available only while the event is `planning` **and** the item is `planned`. Otherwise existing votes stay visible but read-only.
- BR-04.4 One vote per member per item; a member can set, change or clear only their own vote. Enforced by DB unique `(setlist_item_id, user_id)`.
- BR-04.5 Display: one chip per **active** member (name or initials with 👍 / 👎 / —) plus a summary ("3 👍 · 1 👎 · 1 not voted"). Votes by since-deactivated members are kept but not displayed or counted.
- BR-04.6 Removing a planned item deletes its votes with it.

**AC**
- AC-04.1 Given two members vote *Interested*, one *Not interested* and two have not voted, the item shows 2 / 1 / 2 not voted and each member's state.
- AC-04.2 Given a member already voted, when they vote again, exactly one vote row exists with the new value; clearing removes it.
- AC-04.3 Given an item with 5 *Interested* votes, its status, position and the song are unchanged.
- AC-04.4 Given the event is `completed` or the item is `played`, casting a vote is rejected with `CONFLICT`, and existing votes are still returned.
- AC-04.5 Given member A, they cannot change member B's vote (the operation only ever targets the caller's own vote).
- AC-04.6 Given a planned item with votes is removed, its votes no longer exist.

## FR-05 Suggestion comments — WITHDRAWN (v0.3)

Discussion threads belonged to the removed suggestions board. Deferred to the backlog ([roadmap](07-roadmap-and-traceability.md#backlog-not-scheduled)); the id is retired.

## FR-06 Events — MVP

**US-06.1** As a member, I create an event (name, type, date/time, venue, description).
**US-06.2** As a member, I see upcoming (planning) and past (completed/cancelled) events.
**US-06.3** As a member, I change an event's status and details.

**Fields:** name (required), type (rehearsal / jam / gig / private / other — `gig` covers public performance), starts_at (required), venue, description, status (planning / completed / cancelled, shown as Upcoming / Done / Cancelled; [ADR-0023](../adr/0023-three-event-statuses.md)).

**BR**
- BR-06.1 All members can create and edit events. Events are never hard-deleted; cancel instead. Admin can archive.
- BR-06.2 "Upcoming" = status planning regardless of date (an event that has passed but isn't completed is flagged "needs wrap-up" on Home).
- BR-06.3 Marking an event **completed** is allowed any time; players typically record performances first (FR-08). Completing with items still `planned` prompts "Mark remaining as skipped?" (default: leave planned).
- BR-06.4 Editing the date of a completed event changes the derived `played date` of its performances (documented behaviour).
- BR-06.5 Each event has exactly one setlist, created implicitly (no empty-setlist row needed).

**AC**
- AC-06.1 Given a new event with a name and date, then it appears under Upcoming with status `planning` and an empty setlist.
- AC-06.2 Given a completed event, it appears only under Past.

## FR-07 Setlists — MVP

**US-07.1** As a member, I add songs to an event's setlist from the unified song search ([FR-14](#fr-14-song-search-and-external-metadata-musicbrainz--mvp)): Songbook results, MusicBrainz results, or a manual entry. Choosing a song not yet in the Songbook creates it (status `New`) together with the setlist item.
**US-07.2** I reorder songs by drag-and-drop and with up/down controls (touch- and keyboard-accessible).
**US-07.3** I set planned key and per-song notes.
**US-07.4** I see each song's chords and lyrics links and whether it has been played before.
**US-07.5** I see how many songs an event's setlist has.

**BR**
- BR-07.1 A setlist item references a Song; the same song may appear more than once in an event (e.g. reprise) — allowed, with a gentle warning.
- BR-07.2 Order is an integer `position`; reorder is one transactional operation ([ADR-0014](../adr/0014-setlist-ordering.md)); positions are always contiguous `1..n`.
- BR-07.3 Planned key defaults to the song's preferred key, otherwise empty. Keys follow the [key format](04-data-model.md#musical-key-format).
- BR-07.4 Each item shows: position, title, artist, planned key, "played before (N×, last date)" or "new to stage", plan notes, **Chords / Lyrics / YouTube / Spotify buttons** (*Find chords* / *Find lyrics* while no link is saved, BR-03.9, BR-03.11) (new tab, `rel="noopener noreferrer"`, ≥ 44 px tap target), and each member's vote ([FR-04](#fr-04-event-song-votes-view-only--mvp)).
- BR-07.5 Items can be added while the event is `planning` or `completed` (the last supports impromptu songs, FR-08). Not when `cancelled`.
- BR-07.6 Removing an item from a setlist with status `planned` deletes the item; items already `played`/`skipped` cannot be removed (they are history) — set to `skipped` instead.
- BR-07.7 *(retired, [ADR-0021](../adr/0021-remove-song-status.md))* There is no readiness summary. Event cards and the event page show the number of songs in the setlist.

**AC**
- AC-07.1 Given items [A,B,C], moving C to position 1 yields [C,A,B] with positions 1,2,3, in one transaction; a failure leaves the original order.
- AC-07.2 Given a song with preferred key `G`, adding it sets `planned_key = G`.
- AC-07.3 Given a `played` item, remove is rejected; marking `skipped` works.
- AC-07.4 Given two members reorder at the same time, the final order is valid and contiguous (no duplicates/gaps).
- AC-07.5 Given a song in two events, deleting/removing it from one leaves the other and its history intact.
- AC-07.6 Given a MusicBrainz candidate not in the Songbook is added to a setlist, then one song row (status `New`, with `external_id`) and one setlist item exist, created in one transaction; a failure creates neither.
- AC-07.7 Given a setlist item with a chords URL, its row contains a link whose `href` equals the stored URL.

## FR-08 Performance tracking — MVP

**US-08.1** After an event, any member sets each item to Planned / Played / Skipped.
**US-08.2** When marking Played I record the actual key and performance notes.
**US-08.3** I add a song that was not in the setlist (impromptu), directly as Played.
**US-08.4** I edit these records afterwards.

**BR**
- BR-08.1 Actual key defaults to the planned key (editable); stored separately from planned key — both are retained.
- BR-08.2 `recorded_by` and `recorded_at` are stored when status moves to played/skipped or the performance fields change.
- BR-08.3 **Played date is derived** from the event's `starts_at`; there is no stored played date.
- BR-08.4 An item can go Played → Planned/Skipped (correction). History stats update automatically because they are derived.
- BR-08.5 Impromptu items are flagged `is_unplanned = true` and append at the end by default.
- BR-08.6 Editing one item never modifies other items or other events.

**AC**
- AC-08.1 Given item planned in `F#m`, when marked played in `Em`, then planned_key = `F#m`, actual_key = `Em`, and the song page shows last key `Em`.
- AC-08.2 Given an impromptu add, the item exists with `is_unplanned = true`, `status = played`.
- AC-08.3 Given a played item corrected to skipped, the song's times-played decrements by one.
- AC-08.4 Given Song X played in events E1 and E2, editing E1's performance notes leaves E2 unchanged.

## FR-09 Song history and derived stats — MVP

**US-09.1** On a song page I see: total performances, last played date, last played key, previous keys, events played, longest gap between plays, and a reverse-chronological history list.

**BR**
- BR-09.1 All numbers are computed from `setlist_items` where `status = 'played'` joined to `events.starts_at`. No stored counters ([ADR-0006](../adr/0006-song-suggestion-performance-separation.md)).
- BR-09.2 Cancelled events are excluded even if items are marked played (cancel is a status on the event; its items don't count). Completed and non-cancelled events count.
- BR-09.3 Longest gap = max difference between consecutive played dates; shown only with ≥ 2 plays.
- BR-09.4 For the Songbook list, stats are provided by a single aggregate query (no N+1).

**AC**
- AC-09.1 Given plays 2026-09-05 (G), 2026-10-12 (A), 2026-11-21 (G): times played = 3, last = 2026-11-21, keys = {G, A}, longest gap = 40 days (37 and 40 days between consecutive plays).
- AC-09.2 Given a never-played song, the page shows "Not played yet" and the "never played" filter includes it.

## FR-10 Home page — MVP

Answers: *What are we playing next? What is new in the Songbook? What did we play recently?* Action-oriented; no charts.

**Sections (in order)**
1. **Next event** card: name, date, venue, number of songs, button *Open setlist*. If none: "No upcoming event — Create one".
2. **Recently added**: the newest songs in the Songbook (max 8), each with its play count.
3. **Recently played**: last 8 performances (song, date, event).
4. **Quick actions**: Add song · Create event (also a floating "+" on every screen).
5. **Needs wrap-up** (conditional): past events not yet completed.

Votes do not appear on Home (BR-04.2).

**AC** Given no data, Home shows the empty states and quick actions only. Given an upcoming event, it shows the soonest by `starts_at` among planning events.

## FR-11 Rehearsal view — WITHDRAWN (v0.3)

Removed from scope. Chord/YouTube/Spotify links, planned key and plan notes are shown directly on each setlist row and are touch-friendly, which covers the practical need. The id is retired and must not be reused; if the need returns it gets a new FR number and a spec update.

## FR-12 Band settings, archive/restore, data export — MVP

**Admin only:** rename band; time zone; member limit; view archived songs/events and restore them; **Export** all band data as a single JSON file and the Songbook + performances as CSV.

**BR**
- BR-12.1 Export includes songs, their chord sheets (FR-18), events, setlist items (with their votes), every member's personal playlists (FR-19), members (name, login ID, email if any, picture, instruments, bio, role, active — no password data, no tokens; the login ID is what a restore needs to let people sign in again). Schema-versioned (`exportVersion`, now 4); `db:restore` still accepts version 1, 2 and 3 files (members of a version 1 file get login IDs from their emails; older files have no chord sheets or no playlists). The metadata cache is not exported.
- BR-12.2 Export is generated on demand, streamed to the admin, and not stored.
- BR-12.3 There is no import UI. Restore is an operator CLI (`npm run db:restore -- export.json`, M6) that loads an export into an **empty** database after migrations; it refuses to run on a non-empty one. The first active admin gets the password given in `RESTORE_ADMIN_PASSWORD`; other members receive reset links from the Members page. See [deployment guide](../guides/deployment.md#backup-and-restore).

**AC** Given a Member, the export route returns 403. Given admin, the JSON validates against the published export schema and contains no `password`/`token` fields.

## FR-13 Activity recording — MVP (record) / P2 (feed UI)

Every significant mutation appends an `activity_events` row: actor, verb, entity type/id, summary text snapshot, timestamp. Verbs include: `song.added`, `song.updated`, `vote.cast`, `event.created`, `event.status_changed`, `setlist.item_added`, `setlist.reordered`, `performance.status_changed`, `performance.updated`, `performance.added_unplanned`, `member.joined` (also `song.starter_added`, `song.sheet_saved`, `song.sheet_removed`, `vote.cleared`, `setlist.item_updated`, `setlist.item_removed`, `member.role_changed`, `member.deactivated`, `member.reactivated`, `band.updated`, `export.downloaded`).
P2 shows a chronological feed on Home ("Arjun added a song"). The recorder is part of the service layer so new features inherit it ([ADR-0007](../adr/0007-feature-module-architecture.md)).

**AC** Given a vote is cast, an `activity_events` row is written in the same transaction.

## FR-14 Song search and external metadata (MusicBrainz) — MVP

**US-14.1** As a member adding a song (from the Songbook or from an event's setlist), I type a title and/or artist and see, together: (a) matching songs already in the Songbook, (b) matching results from MusicBrainz, and (c) an "Add manually" option.
**US-14.2** I pick a result to prefill the form, paste a chords link if I have one, review, and confirm.
**US-14.3** If online search is slow or unavailable, I can still add the song manually without losing what I typed.

**BR**
- BR-14.1 **Layered, non-blocking.** Songbook results appear immediately; online results load afterwards with a loading indicator. Adding manually is always possible.
- BR-14.2 **Triggering.** Online search runs after ≥ 3 characters with a 500 ms debounce, or on Enter; at most one request in flight per user.
- BR-14.3 **Server-side only.** The browser never calls MusicBrainz. A Server Action (`searchSongMetadata`) calls it through the `SongMetadataProvider` interface ([ADR-0009](../adr/0009-metadata-provider-interface.md), [ADR-0017](../adr/0017-musicbrainz-search-in-mvp.md)).
- BR-14.4 **Politeness and limits.** At most 1 outbound request per second per server instance, 10 online searches per member per minute, and results cached in the database for 7 days by normalised query (`metadata_cache`), so repeated searches cost no outbound calls. Requests carry `User-Agent: ChordBaseHub/<version> (<contact>)`, where `<contact>` is a web address or email address of the owner's choosing: env `MUSICBRAINZ_CONTACT` when it holds a real value, otherwise the value an admin saved under **Settings** (BR-14.10). Placeholder values are ignored.
- BR-14.5 **Privacy.** Only the query text is sent to MusicBrainz. No member, band or session data is ever included.
- BR-14.6 **Results.** Up to 8 candidates, identical normalised (title, artist) pairs collapsed, showing title, artist, earliest release year when available, and the label "MusicBrainz". A candidate that matches a Songbook song (same duplicate rules as BR-03.1) is shown as "In Songbook" and selecting it uses the existing song.
- BR-14.7 **Candidates are proposals.** Selecting one only prefills title, artist and (if supplied) genre, and keeps `external_source`/`external_id` (the MusicBrainz recording id) as an informational reference. Nothing is saved until the member confirms; every field stays editable. Chords links remain user-pasted (no scraping).
- BR-14.8 **Fail soft.** Timeout (3 s), HTTP 429/503, or network error → "Online search unavailable — add it manually", logged without PII, one retry with backoff at most, and a 60 s circuit breaker (opens after 2 failed searches in a row) so a failing provider is not hammered.
- BR-14.9 **Switch off.** `MUSIC_SEARCH_PROVIDER=none` disables online search; everything else keeps working.
- BR-14.10 **Contact not set up.** With no real contact from the environment or Settings, online search does not run: the add-song screen says it is not set up (admins get a link to Settings, members are told to ask an admin) and manual entry works as usual. Only admins can read or change the saved contact; changes are recorded in the activity log without the value.

**AC**
- AC-14.1 Given the provider returns 3 recordings, one of which matches an existing Songbook song, the matching one is labelled "In Songbook" and choosing it creates no new song row.
- AC-14.2 Given the provider times out, the add-song form remains usable and shows the unavailable message; no error page.
- AC-14.3 Given the same query twice within 7 days, the provider is called once (second served from cache).
- AC-14.4 Given 11 searches within a minute by one member, the 11th returns `RATE_LIMITED` without calling the provider.
- AC-14.5 Given a selected candidate, nothing is persisted until Save, and the saved song has the edited values plus `external_id`.
- AC-14.7 Given no contact in the environment or Settings, searching returns `not_configured` and the provider is never called; after an admin saves a valid contact the next search runs. A placeholder or malformed contact is rejected with a field error.
- AC-14.6 Given any outbound request, its URL and headers contain no member, band or session data and the User-Agent matches the configured format.

## FR-15 PWA and offline — P2

Installable PWA; cache the next event's setlist for offline viewing; optional in-app "event this week" badge. No email or push notifications.

## FR-16 Advanced filters — P2

Contributor filter, preferred key filter, play-frequency tiers, saved filters. (Basic filters ship in MVP, see BR-03.5.)

## FR-17 AI features — P3

Pluggable provider for metadata and for setlist recommendations ("90-minute acoustic set, avoid the last two events"). Always proposals; never silent writes. Requires adding `duration_seconds` to songs (additive migration). Out of MVP scope.

## FR-18 Chord sheets — MVP (stage 1)

Decision and reasoning: [ADR-0022](../adr/0022-in-app-chord-sheets.md).

**US-18.1** As a member, I type or paste the chords of a song (for a medley: of all its parts) into the app, so the band does not depend on a link or on someone's private document.
**US-18.2** As a member, I note the key, the capo fret, the tempo and a short remark above the sheet.
**US-18.3** As a member playing from my phone, I open the sheet full screen, choose a text size, and let it scroll by itself at a speed I choose.

**Business rules**
- BR-18.1 A song has **at most one** chord sheet. It is plain text, up to 20,000 characters, typed or pasted as the member would write it down. It is stored tidied: Unix line ends, tabs as four spaces, no trailing spaces, no blank lines at the start or end. It is always shown as text, never interpreted as markup.
- BR-18.2 Any member can create, replace and remove a song's sheet (like the song's other details). The whole sheet is replaced on save; the last save wins; the view says who changed it last and when. Saving is recorded in the activity log.
- BR-18.3 **Details above the sheet**, all optional: **key** the sheet is written in (same format as a song's key; a new sheet starts with the song's preferred key), **capo** fret 1–11 or none, **tempo** 30–300 BPM, and a **note** of up to 200 characters (tuning, strumming, who starts).
- BR-18.4 **How lines are shown.** A line starting with `# ` is a heading: one part of a medley. `[Chorus]`, or a section word such as *Intro, Verse, Chorus, Bridge, Outro, Mukhda, Antara*, optionally with a number, a short remark in brackets or a repeat mark (`Verse 2:`, `Chorus x2`), is a section label. A line that consists only of chords (and bar or repeat marks) is shown stronger. Every other line is words. Chords and words are shown in a fixed-width font with their spaces kept and without wrapping, so chords typed above words stay above them; a line wider than the screen scrolls sideways.
- BR-18.5 Saving an **empty** sheet removes it. There is no separate delete.
- BR-18.6 A song with a sheet shows **Chord sheet** on its page (otherwise *Write chord sheet*), and **Sheet** on every setlist row, before the Chords link. On Songbook and Home rows, which have room for one chords control, **Sheet** takes the place of the Chords (or Find chords) link; the song's page still shows both. The links to chord pages elsewhere stay as they are; a song can have both.
- BR-18.7 **Play view.** A page without the app's navigation: title, the details, the sheet. Controls: start/pause the scroll (also the Space key), ten speeds, eight text sizes, back to the top. The scroll moves at a constant speed that does not depend on the device's frame rate or display scaling, follows the member if they scroll by hand, and stops by itself at the end. While it scrolls the screen is kept awake where the browser allows it. Speed (per song) and text size are remembered **on the device**, not on the server.
- BR-18.8 **Privacy.** Sheets belong to the band and are visible to its members only. They are part of the JSON export (which is therefore to be kept private) and of nothing public: they are never in the starter songbook or anywhere else in the project's files. The app never fetches chords or lyrics from other sites ([ADR-0009](../adr/0009-metadata-provider-interface.md)).
- BR-18.9 **Stepping through a setlist.** **Sheet** on a setlist row (Plan and Record) opens the play view knowing its event (`?event=…&item=…`). The play view then shows the song's place ("3 of 8"), steps to the previous and next entry of the setlist in its current order (also the left and right arrow keys), and closes back to the event instead of the song. Every entry is a step: a song without a sheet shows a page with its saved chords link (or the chord search) and *Write chord sheet*. A new song starts at the top, not scrolling. If the event is gone or the song is no longer on its setlist, the sheet is shown on its own.

**Acceptance criteria**
- AC-18.1 Given a member saves a sheet with headings, a label, chord lines and words, then every member of the band sees exactly those lines, in that order, with the spaces inside lines unchanged.
- AC-18.2 Given text containing HTML is saved, it is displayed as the characters typed.
- AC-18.3 Given capo 0 (or none), no capo is shown; capo 12, tempo 20 or a key such as `H` is refused with a field error.
- AC-18.4 Given a member of another band, or no session, reading or saving the sheet is refused and nothing changes.
- AC-18.5 Given a sheet is saved empty, the song has no sheet afterwards and its page offers *Write chord sheet* again.
- AC-18.6 Given the scroll runs at a speed of *n* pixels per second for 10 seconds, the page has moved 10 × *n* pixels (within one pixel), at 5 or at 144 frames per second and on displays scaled 1.25, 1.5 or 2 times.
- AC-18.7 Given the member scrolls by hand while the scroll runs, it continues from there. At the end of the sheet it stops.

- BR-18.10 **Transpose.** In the play view a sheet with at least one chord line can be moved up or down by up to 11 semitones, and back to *as written*. Only chord lines move (root and slash bass; the rest of the chord is kept); words, headings and labels stay as typed, so a chord written inside a line of words does not move. Chords keep their column above the words: the spaces after a chord give or take the difference when its name gets longer or shorter, and two chords never run together. The key shown above the sheet moves with it. When the sheet has a key the chords are spelled for the key it lands in (flats in flat keys, sharps in sharp keys); without one each chord keeps its own sharps or flats. Capo and tempo are shown as written. The choice is remembered per song **on the device**; the stored sheet never changes.

**Planned next** (not built): stage 2, chord-aware help: "finish in mm:ss" pacing, ChordPro input; transpose is built (BR-18.10). Stage 3: offline use (with FR-15); stepping through an event's setlist is built (BR-18.9).

## FR-19 Personal playlists — after MVP

Decision and reasoning: [ADR-0024](../adr/0024-personal-playlists.md).

**US-19.1** As a member, I keep my own lists of songs from the band's Songbook (what I am practising, a set for a gig of my own, the songs I sing), as many as I need, in the order I want.
**US-19.2** As a member, I open one of my playlists and go through its chord sheets one after the other.
**US-19.3** As a member, I know that nobody else sees my playlists and that using them does not change what the band's pages say about a song.

- BR-19.1 A playlist has a **name** (1 to 80 characters, one line; two playlists may share a name) and belongs to the member who created it, its **owner**. A member can have up to 30.
- BR-19.2 **Only the owner** sees or changes a playlist. For anyone else, an admin included, every operation answers as if the playlist did not exist (`NOT_FOUND`), and no page of the app names it.
- BR-19.3 A playlist holds **references to songs of the band's Songbook**, never copies: a change to the song (title, links, chord sheet) shows in every playlist. A song that is not in the Songbook is added there first; any member can do that (FR-03).
- BR-19.4 A song is in a playlist **at most once**; adding it again changes nothing and says so. A playlist holds up to 200 songs. An archived song cannot be added; one that is archived later stays in the playlist, marked *Archived*.
- BR-19.5 Songs are added at the end. The owner can **reorder** them, **remove** one, and keep a **note** of up to 200 characters on each (for example "capo 2, start soft"). Positions are 1…n without gaps.
- BR-19.6 The owner can **rename** and **delete** a playlist. Deleting really removes the playlist and its entries (it carries no history); the songs stay in the Songbook.
- BR-19.7 **Play view.** *Sheet* on a playlist row, and **Play through** at the top of the playlist, open the play view knowing the playlist (`?list=…`). It then behaves as for a setlist (BR-18.9): the place ("3 of 8"), previous and next, close back to the playlist, and a page with the chords link for a song without a sheet. If the playlist is not the caller's or the song is not in it, the sheet is shown on its own.
- BR-19.8 Playlists **never affect play statistics**: times played, last played, keys and history come from event setlists alone (FR-09). A playlist has no "played" state. Nothing about playlists is written to the activity log (FR-13), which belongs to the band.
- BR-19.9 A deactivated member's playlists are kept and are theirs again when they are reactivated (BR-02.4).
- BR-19.10 The JSON export contains every member's playlists so that a restore keeps them (BR-12.1). The export text says so; the file is to be kept private.

**Where it shows.** *Playlists* in the account links (beside Members and Profile). On a song's page, *Your playlists* lists the member's playlists that hold the song and adds it to another.

- AC-19.1 Given member A's playlist, when member B, an admin or a member of another band reads, renames, deletes, reorders it, adds to it, or removes or annotates one of its entries, then the answer is `NOT_FOUND` and nothing changes.
- AC-19.2 Given a song in a playlist that was never played at an event, then its page and the Songbook show zero plays.
- AC-19.3 Given a song already in a playlist, when it is added again, then the playlist is unchanged and the answer says it was already there.
- AC-19.4 Given a playlist of three songs, when the first is removed, then the other two are at positions 1 and 2.
- AC-19.5 Given a member with 30 playlists, or a playlist with 200 songs, then creating or adding one more is refused with a message that says why.
- AC-19.6 Given a reorder request that does not list exactly the playlist's current entries, then it is refused (`CONFLICT`) and the order is unchanged.
- AC-19.7 Given an export, when it is restored into an empty database, then every playlist has its owner, songs, order and notes; a version 3 file restores with no playlists.

**Not built:** recording practice or personal performances; sharing a playlist with bandmates; copying a playlist into an event; adding to a playlist from a Songbook row.
