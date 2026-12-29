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
| FR-13 | Activity recording, and the activity page for admins | MVP (recording); page built |
| FR-14 | Song search and external metadata (MusicBrainz) | **MVP** |
| FR-15 | Installable app, and offline setlist | Install built; offline P2 |
| FR-16 | Advanced Songbook filters and sorting | P2 (basic ones MVP, see FR-03) |
| FR-17 | AI metadata and setlist recommendations | P3 |
| FR-18 | Chord sheets: editor and play view with auto-scroll | **MVP** (stages 1 and 2 built; offline planned) |
| FR-19 | Personal playlists | After MVP (built) |
| FR-20 | Bulk upload of songs from a list, with a review | After MVP (built) |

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

**Fields** (title mandatory, everything else optional): title, artist, chords URL, YouTube URL, Spotify URL, genre, tags (free text, multiple), preferred key, length, notes.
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
- BR-03.13 **Song length.** A song can carry how long it runs. It is typed as minutes and seconds (`3:45`; a bare number is minutes; at most two hours), stored as whole seconds, optional, and cleared by saving the field empty. It is shown on the song's page and on setlist rows, is the last column of the Songbook CSV (written with hours, `0:03:45`, so that a spreadsheet reads a length of time and not a time of day), and adds up to the length of a setlist ([BR-07.8](#fr-07-setlists--mvp)) and of a playlist. An online result that knows a recording's length prefills it (BR-14.7). Songs that existed before this field have no length until a member gives one; nothing guesses it. The play view can pace its scroll by it (BR-18.12).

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
- AC-03.12 Given a member saves the length `3:45`, the song stores 225 seconds and shows `3:45`; saving the field empty clears it; `3:75`, `abc`, `0` or more than two hours is refused with an error on that field. Saving only a link (BR-03.8) leaves the length as it was.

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
- BR-06.6 **Starting from another list.** When creating an event a member can start its setlist as a copy of an earlier event's setlist (any event of the band, whatever its status) or of one of their **own** playlists ([FR-19](#fr-19-personal-playlists--after-mvp)). Copied: the songs in their order (a song that is there twice stays twice), for each the key last used there (the key played if one was recorded, else the planned key, else the song's preferred key) and the plan notes. Not copied: votes, played or skipped state, performance notes and, from a playlist, the member's private notes. Archived songs are left out. The event and its songs are created in one transaction and leave one line in the activity log, which names the earlier event but never a playlist. A playlist that is not the caller's is answered exactly like one that does not exist ([ADR-0024](../adr/0024-personal-playlists.md)). The event page offers *Use this setlist again* and a playlist's page *Create an event from this playlist*; both open the create form with that list chosen.
- BR-06.7 **Taking an event out of the app.** The event page offers three things, none of which changes anything. **Copy setlist** puts plain text on the clipboard for the band's chat: the event's name, its date and time in the band's zone, the venue, the songs in order with artist and key (songs marked skipped are left out; the key played wins over the planned one), the number of songs with the length of the set (BR-07.8), and the address of the event. On a touch device **Share** hands the same text to the phone's share sheet. **Add to calendar** downloads the event as an iCalendar file (`/api/events/[id]/calendar`): its start, a length of one hour (the app stores no end time), venue, description, the same setlist text and the address; a cancelled event is marked cancelled. Text and file hold only what the event page shows: no votes, notes or members' names. The file is for members only, made on request and never stored, and the app itself sends nothing anywhere (NFR-13).

**AC**
- AC-06.1 Given a new event with a name and date, then it appears under Upcoming with status `planning` and an empty setlist.
- AC-06.2 Given a completed event, it appears only under Past.
- AC-06.3 Given event E1 with the songs [A (planned in G, played in A), B, C (archived since), A again], when a member creates E2 from E1, then E2 has [A in A, B, A] as planned songs without votes, E1 is unchanged, and one activity entry names E1.
- AC-06.4 Given member M's playlist P, when another member or an admin creates an event from P, then the answer is the same validation error as for a list that does not exist and no event is created; when M does, the event has P's songs in order, and neither the event nor the activity log names P or carries its notes.
- AC-06.5 Given an event named `Jam` followed by a line break and `ATTENDEE:x`, with a comma in its venue and three songs, the calendar file holds exactly one event whose name, place and description are escaped text, no line is longer than 75 bytes, and its start is the event's instant in UTC.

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
- BR-07.4 Each item shows: position, title, artist, planned key, "played before (N×, last date)" or "new to stage", the song's length when it has one (BR-03.13), plan notes, **Chords / Lyrics / YouTube / Spotify buttons** (*Find chords* / *Find lyrics* while no link is saved, BR-03.9, BR-03.11) (new tab, `rel="noopener noreferrer"`, ≥ 44 px tap target), and each member's vote ([FR-04](#fr-04-event-song-votes-view-only--mvp)).
- BR-07.5 Items can be added while the event is `planning` or `completed` (the last supports impromptu songs, FR-08). Not when `cancelled`.
- BR-07.6 Removing an item from a setlist with status `planned` deletes the item; items already `played`/`skipped` cannot be removed (they are history) — set to `skipped` instead.
- BR-07.7 *(retired, [ADR-0021](../adr/0021-remove-song-status.md))* There is no readiness summary. Event cards and the event page show the number of songs in the setlist.
- BR-07.8 **Length of a set.** Where songs have a length (BR-03.13) the event page shows their sum beside the number of songs, rounded to minutes: "8 songs · 34 min". Songs marked skipped do not count; a song that is on the setlist twice counts twice. While some songs have no length the sum is a lower bound and says so ("over 34 min"); when none has one, nothing is shown. Derived on every read, never stored. A playlist shows the same sum for its songs.

**AC**
- AC-07.1 Given items [A,B,C], moving C to position 1 yields [C,A,B] with positions 1,2,3, in one transaction; a failure leaves the original order.
- AC-07.2 Given a song with preferred key `G`, adding it sets `planned_key = G`.
- AC-07.3 Given a `played` item, remove is rejected; marking `skipped` works.
- AC-07.4 Given two members reorder at the same time, the final order is valid and contiguous (no duplicates/gaps).
- AC-07.5 Given a song in two events, deleting/removing it from one leaves the other and its history intact.
- AC-07.6 Given a MusicBrainz candidate not in the Songbook is added to a setlist, then one song row (status `New`, with `external_id`) and one setlist item exist, created in one transaction; a failure creates neither.
- AC-07.7 Given a setlist item with a chords URL, its row contains a link whose `href` equals the stored URL.
- AC-07.8 Given a setlist of songs of 4:00, 5:00, no length and 4:00 again, the page shows "4 songs · over 13 min"; after the first is marked skipped, "over 9 min"; with every counted song's length known, the plain total.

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
- BR-12.1 Export includes songs (with their length), their chord sheets (FR-18), events, setlist items (with their votes), every member's personal playlists (FR-19), members (name, login ID, email if any, picture, instruments, bio, role, active — no password data, no tokens; the login ID is what a restore needs to let people sign in again). Schema-versioned (`exportVersion`, now 5); `db:restore` still accepts version 1 to 4 files (members of a version 1 file get login IDs from their emails; older files have no chord sheets, no playlists or no song lengths, and restore as such). The metadata cache is not exported.
- BR-12.2 Export is generated on demand, streamed to the admin, and not stored.
- BR-12.3 There is no import UI for a backup (songs alone can be added from a list, FR-20). Restore is an operator CLI (`npm run db:restore -- export.json`, M6) that loads an export into an **empty** database after migrations; it refuses to run on a non-empty one. The first active admin gets the password given in `RESTORE_ADMIN_PASSWORD`; other members receive reset links from the Members page. See [deployment guide](../guides/deployment.md#backup-and-restore).

**AC** Given a Member, the export route returns 403. Given admin, the JSON validates against the published export schema and contains no `password`/`token` fields.

## FR-13 Activity recording and the activity page — MVP (record), page built

Every significant mutation appends an `activity_events` row: actor, verb, entity type/id, summary text snapshot, timestamp. Verbs include: `song.added`, `song.updated`, `vote.cast`, `event.created`, `event.status_changed`, `setlist.item_added`, `setlist.reordered`, `performance.status_changed`, `performance.updated`, `performance.added_unplanned`, `member.joined` (also `song.starter_added`, `song.sheet_saved`, `song.sheet_removed`, `vote.cleared`, `setlist.item_updated`, `setlist.item_removed`, `member.role_changed`, `member.deactivated`, `member.reactivated`, `band.updated`, `export.downloaded`).
The recorder is part of the service layer so new features inherit it ([ADR-0007](../adr/0007-feature-module-architecture.md)).

- BR-13.1 **Activity page** ([ADR-0027](../adr/0027-activity-page-for-admins.md)). Admins have a page, **Activity**, that lists the log newest first: the time in the band's zone, grouped by day, and the sentence written when it happened ("Bo added Hotel California to Friday Jam"). An entry about a song or an event links to it. The list can be narrowed to songs, events (with setlists and performances), votes, members, or settings (band settings, the online search contact, export downloads), and shows 50 entries a page.
- BR-13.2 **Admins only, read only.** The page and its operation are refused to members (`FORBIDDEN`): the log names who voted how, who changed a role and who downloaded a backup, which is for whoever looks after the band. It shows the caller's band only. Looking at it writes nothing.
- BR-13.3 The log holds everything recorded since the first release, so the page shows that history from the day it ships; no migration is needed. Personal playlists never appear, because nothing about them is logged (BR-19.8). A feed on Home for all members is not built.

**AC**
- AC-13.1 Given a vote is cast, an `activity_events` row is written in the same transaction.
- AC-13.2 Given a member, listing the activity returns `FORBIDDEN`; given an admin of band A, no entry of band B is returned.
- AC-13.3 Given seven entries and three to a page, the three pages hold each entry exactly once, newest first, also when several entries were written at the same instant.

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
- BR-14.6 **Results.** Up to 8 candidates, identical normalised (title, artist) pairs collapsed, showing title, artist, earliest release year and the recording's length when available, and the label "MusicBrainz". A candidate that matches a Songbook song (same duplicate rules as BR-03.1) is shown as "In Songbook" and selecting it uses the existing song.
- BR-14.7 **Candidates are proposals.** Selecting one only prefills title, artist and (if supplied) genre and length, and keeps `external_source`/`external_id` (the MusicBrainz recording id) as an informational reference. Nothing is saved until the member confirms; every field stays editable. Chords links remain user-pasted (no scraping).
- BR-14.8 **Fail soft, and say why.** Timeout (3 s), HTTP 429/503, or network error → the add-song screen says that online search is not working **and the reason**, in one sentence: no answer in time; a secure connection refused because the network the app runs on presents a certificate it does not trust (a network that inspects traffic); the address not found; no connection; the provider limiting requests, busy, refusing the request or answering with an error; an answer the app cannot read; or the search paused by the circuit breaker, with the failure that caused the pause. A short technical code (`HTTP 503`, `SELF_SIGNED_CERT_IN_CHAIN`) is shown beside it for whoever runs the app. The reason never contains the search text, member data, or an error's own message. Adding by hand stays available and nothing typed is lost. Logged without PII, one retry with backoff at most, and a 60 s circuit breaker (opens after 2 failed searches in a row) so a failing provider is not hammered.
- BR-14.9 **Switch off.** `MUSIC_SEARCH_PROVIDER=none` disables online search; everything else keeps working.
- BR-14.10 **Contact not set up.** With no real contact from the environment or Settings, online search does not run: the add-song screen says it is not set up (admins get a link to Settings, members are told to ask an admin) and manual entry works as usual. Only admins can read or change the saved contact; changes are recorded in the activity log without the value.

**AC**
- AC-14.1 Given the provider returns 3 recordings, one of which matches an existing Songbook song, the matching one is labelled "In Songbook" and choosing it creates no new song row.
- AC-14.2 Given the provider times out, the add-song form remains usable and shows that online search is not working, with the reason; no error page.
- AC-14.3 Given the same query twice within 7 days, the provider is called once (second served from cache).
- AC-14.4 Given 11 searches within a minute by one member, the 11th returns `RATE_LIMITED` without calling the provider.
- AC-14.5 Given a selected candidate, nothing is persisted until Save, and the saved song has the edited values plus `external_id`.
- AC-14.7 Given no contact in the environment or Settings, searching returns `not_configured` and the provider is never called; after an admin saves a valid contact the next search runs. A placeholder or malformed contact is rejected with a field error.
- AC-14.6 Given any outbound request, its URL and headers contain no member, band or session data and the User-Agent matches the configured format.
- AC-14.8 Given the network presents a certificate the server does not trust, the result is `unavailable` with the reason `certificate`, a sentence that names the provider, and the code `SELF_SIGNED_CERT_IN_CHAIN`. Given an error whose own message holds a file path, the reason carries neither that message nor the path. Given two failures in a row, the third search makes no request and its reason says the search is paused and what failed.

## FR-15 Installable app and offline — install built, offline P2

- BR-15.1 **Installable** ([ADR-0026](../adr/0026-installable-web-app.md)). The site carries a web app manifest and its own icons, drawn for the app and served by it. A phone or a computer can keep the site on its home screen or among its apps; opened from there it starts on Home, without the browser's bars, under the name *ChordBase Hub*. The manifest and the icons can be read without signing in and say nothing about the band; every page still needs a session.
- BR-15.2 **Not offline yet.** There is no service worker: the installed app needs a connection exactly as the site in a browser does. Keeping the next event's setlist and sheets on the device for offline use stays Phase 2, as does an optional in-app "event this week" badge. No email or push notifications.

**AC** AC-15.1 Given the manifest, every icon it names exists with the size it states, `start_url` is `/home` and `display` is `standalone`.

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
- BR-18.3 **Details above the sheet**, all optional: **key** of the song or of the typed chords (same format as a song's key; a new sheet starts with the song's preferred key; with a capo the two differ, see BR-18.16), **capo** fret 1–11 or none, **tempo** 30–300 BPM, and a **note** of up to 200 characters (tuning, strumming, who starts).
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

- BR-18.10 **Transpose.** In the play view a sheet with at least one chord line can be moved up or down by up to 11 semitones, and back to *as written*. Only chord lines move (root and slash bass; the rest of the chord is kept); words, headings and labels stay as typed, so a chord written inside a line of words does not move. Chords keep their column above the words: the spaces after a chord give or take the difference when its name gets longer or shorter, and two chords never run together. The key shown above the sheet moves with it. Moved chords get the names in common use in the key they land in: `F#m`, `C#m` in A; `Bb`, `Eb` in Bb; `Gb` only in keys that have or borrow it (Bb, Eb, Ab, Db, Cm, Fm, Bbm and Ebm) and `F#` everywhere else. The bass of a slash chord is named from its own chord (`D/F#`, `A/C#`, never `D/Gb`), and a diminished chord from outside the key leads upwards (`G#dim` before `Am`). A sheet without a key is named for the key its chords fit best. A sheet that is not moved is shown exactly as typed. Capo and tempo are shown as written. The choice is remembered per song **on the device**; the stored sheet never changes.

- BR-18.11 **Wrapped lines** ([ADR-0025](../adr/0025-wrapped-sheets-and-chordpro.md)). The play view has a switch, **Wrap lines**. Off, the sheet is shown as typed (BR-18.4). On, lines break at the edge of the screen instead of scrolling sideways: a line of chords directly above a line of words becomes one line of words with each chord over the place it was typed above; a word, with its chords, stays in one piece; a chord typed over the gap between two words, or beyond the end of the words, keeps its distance and is a piece of its own, so a row of chords after a short line of words breaks between the chords; a chord wider than the word under it takes the following words along, so the words keep their spacing. Lines whose layout is the point (tablature, bar grids) never wrap and scroll sideways on their own. A letter with its marks (an accent, a Devanagari vowel sign) counts as one place. The choice is remembered **on the device** for all sheets; until a member chooses, it is on for screens narrower than 640 px and off otherwise. The stored sheet never changes.
- BR-18.12 **Fit to the song.** When the song has a length (BR-03.13) the play view offers **Fit to m:ss**: the scroll then moves at the speed that takes the sheet from its top to its end in the song's length, whatever the text size or the wrapping, and the speed buttons rest. Remembered per song on the device.
- BR-18.13 **ChordPro.** A sheet, or any line of it, may be written or pasted in ChordPro: chords in square brackets inside the words (`[Am]Hello [G]world`) are shown above the place they stand at, wrap with their word and are transposed like any chord; brackets that hold something other than a chord stay in the words (a bar line, a repeat such as `x2` or `N.C.` in brackets is kept with the chords). Of the directives, `{title}` is a heading, `{subtitle}` and `{artist}` a line of text, `{comment}` (also `c`, `ci`, `cb`) and the section starts (`{start_of_chorus}`, `{soc}`, the same for verse, bridge, tab and grid, and `{chorus}`) are labels; section ends and directives about the song or the printed page (`{key}`, `{capo}`, `{tempo}`, `{define}`, fonts, columns…) show nothing. In the editor a stated key, capo and tempo fill those fields while they are still empty. Braces the reader does not know stay visible as typed, like every other line it does not know; so does a directive that needs a value and has none, which is why a chord a member put in braces (`{C}`) never disappears. Directives are read in one pass over the line, like the rest of the parser (NFR-08). No library: the reader is part of the project's own parser.
- BR-18.14 **Chord shapes** ([ADR-0028](../adr/0028-chord-shapes.md)). The play view shows how to play the chords of a sheet, for **guitar** (standard tuning) or **keys**. They are worked out from the chord names on screen, so nothing is entered or stored and a transposed sheet has the shapes of its new chords. The switch **Shapes** lists every chord once, in the order played: beside the sheet on screens from 1024 px, where it is on until switched off, and in a row above the sheet on smaller ones, where it is off. **Tapping a chord** in the sheet (or in the list) opens it, shapes switched on or not: its picture, its notes and, for a guitar, up to three places on the neck, the usual shape first. Tapping it again, the cross or Escape closes it. An open chord stays the same chord of the song when the sheet is transposed, does not move the page, and does not stop the scroll. A guitar shape holds only notes of the chord, has its bass note lowest, spans four frets and needs four fingers at most. Where no shape is known (a name the app does not understand, or for a guitar some rare chords over a foreign bass) it says *No shape known*. The list holds the first 100 different chords of a sheet. The instrument and the switch are remembered **on the device**; which of a chord's shapes was looked at is not.
- BR-18.15 **Chord spellings.** Beside the plain ones (`Am7`, `Dsus4`, `G/B`, `C#m7b5`) these are read as chords: `C6/9`, alterations and additions in brackets (`C7(b9)`, `C7(#9,b13)`, `C(add9)`, `Cm(maj7)`), `Cm/maj7`, `CmM7`, `CMaj7`, `Cø`, `CΔ`, `C7alt`, `Cdom7`, the signs `♯` and `♭` (kept when transposed), and a chord with a star for a remark (`G*`). Such a line is shown and transposed as chords like any other.
- BR-18.16 **Keys and a capo.** The chords of a sheet with a capo are the shapes the guitarist holds. A capo never changes the sheet by itself: chords, key and shapes are shown as typed, for *Guitar* and for *Keys*. A keyboard that plays along needs the chords as they sound, so with *Keys* chosen a sheet with a capo offers the switch **As it sounds**, off until a member turns it on and remembered per song **on the device**: the sheet and its shapes then move up by the capo's fret, on top of the member's own transposing, and a line says so. The key noted above a sheet with a capo may be the one the song sounds in (`F#m`) or the one of the typed chords (`Em`); the app takes the one the chords fit better, and the sounding one when they fit equally well, so the capo is counted once. Chords that fit both keys, which happens with capo 5 or 7 and few different chords, can be taken for the other key; then only the key shown while the sheet is moved is off, never a chord's sound.

- AC-18.8 Given a sheet 3 400 px taller than the screen and a song of 3:45, when the scroll runs fitted to the song for 225 seconds, then the page has moved 3 400 px (within one pixel), at 5 to 144 frames per second.
- AC-18.9 Given `Am          G` typed above `first line of words`, wrapped, `G` is attached to the `f` of "of" and "of" stays in one piece; not wrapped, the two lines are shown as typed.
- AC-18.10 Given `[Am]Hello [G]world` moved up two semitones, the line shows `Bm` over "Hello" and `A` over "world". Given `{key: G}`, `{capo: 2}` and `{tempo: 96}` pasted into an empty editor, the three fields hold G, fret 2 and 96, and the three lines are not part of the sheet as shown.
- AC-18.11 Given the sheets a band stored before this change, every line of them is read as the same kind as before (heading, label, chords, words). Since BR-18.15 there are two exceptions: a line made only of chords, one of them in an added spelling, is now read as chords; and a guitar tab without bar lines (`E--0--2--3--`), which was taken for a chord and moved when transposing, is now shown as typed.

- AC-18.12 Given `Ebmaj7   F6/9   G` moved up two semitones, the line shows `Fmaj7    G6/9   A`.
- AC-18.13 Given any of 40 kinds of chord on any of the twelve roots, and the common ones over any bass, a guitar shape is shown, and every shape shown holds all required notes of the chord and none from outside it.
- AC-18.14 Given a sheet with key F#m, capo 2 and the chords `Em C G D B7`, a member sees key F#m and those chords with *Guitar* and with *Keys*. With *As it sounds* on, the key stays F#m and the chords are `F#m D A E C#7`. Given the key Em instead, the switch shows key F#m and the same chords.
- AC-18.16 Given `B/D#` in a sheet in Em, three semitones up it is `D/F#` and two down `A/C#`. Given `G C D F` in G, one semitone up it is `Ab Db Eb Gb`; given `Eb Ab Bb` without a key, three up it is `F# B C#`.
- AC-18.15 Given the page is scrolling and a member taps a chord, its shape opens and the scroll goes on from where it was; the Space key still pauses it.

**Built since stage 1:** stepping through a setlist (BR-18.9), transpose (BR-18.10), wrapped lines (BR-18.11), fitting the scroll to the song (BR-18.12) ChordPro (BR-18.13) and chord shapes (BR-18.14 to BR-18.16). **Planned next** (not built): offline use (with FR-15).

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

**Where it shows.** *Playlists* in the account links (beside Members and Profile). On a song's page, *Your playlists* lists the member's playlists that hold the song and adds it to another. A playlist's page shows the length of its songs added up (BR-07.8) and offers *Create an event from this playlist* (BR-06.6), which is the owner's own step: the band then sees the songs of that event, never the playlist.

- AC-19.1 Given member A's playlist, when member B, an admin or a member of another band reads, renames, deletes, reorders it, adds to it, or removes or annotates one of its entries, then the answer is `NOT_FOUND` and nothing changes.
- AC-19.2 Given a song in a playlist that was never played at an event, then its page and the Songbook show zero plays.
- AC-19.3 Given a song already in a playlist, when it is added again, then the playlist is unchanged and the answer says it was already there.
- AC-19.4 Given a playlist of three songs, when the first is removed, then the other two are at positions 1 and 2.
- AC-19.5 Given a member with 30 playlists, or a playlist with 200 songs, then creating or adding one more is refused with a message that says why.
- AC-19.6 Given a reorder request that does not list exactly the playlist's current entries, then it is refused (`CONFLICT`) and the order is unchanged.
- AC-19.7 Given an export, when it is restored into an empty database, then every playlist has its owner, songs, order and notes; a version 3 file restores with no playlists.

**Not built:** recording practice or personal performances; sharing a playlist with bandmates; adding a playlist's songs to an event that already exists (a new event can start from one, BR-06.6); adding to a playlist from a Songbook row.

## FR-20 Bulk upload — after MVP

A member adds many songs at once from a list, pasted or in a CSV file, and reviews it before anything is added ([ADR-0029](../adr/0029-bulk-upload-from-a-list.md)).

**US-20.1** As a member, I paste my list or choose a CSV file, and the page shows me how the list has to look.
**US-20.2** As a member, I see which songs are new, which the band already has and which have a mistake, and I choose what is added.
**US-20.3** As a member, I correct a song on the spot instead of going back to my file.

**BR**
- BR-20.1 **Input.** The page *Bulk upload* takes pasted text or a file (`.csv`, `.tsv`, `.txt`); a file's text is put into the same box. It shows the format: the rules, an example, a table of all columns, a template to download and the headings to copy. Any member can use it. At most 500 songs and 800 kB per list.
- BR-20.2 **Reading.** The first line names the columns, in any order; common other names (*Song*, *Singer*, *Key*) are understood. Only **Title** is required. The headings are those of the Songbook CSV export, so an exported file can be read. Values are separated by commas, semicolons or tabs, which is recognised; quotation marks work as usual in CSV. Columns the app has no place for are named and ignored. Without headings the page says so and offers to read the columns in the order of the table; it does not guess. A line that may have been read wrongly is marked for correction and cannot be added before: more values than columns, a missing or curly quotation mark, letters that were lost (`????`). A column without a heading that has values is named. Workbooks, binary files, text that is not UTF-8 and a quotation mark that never closes are each explained.
- BR-20.3 **Tidying.** Read as meant: `f# minor` as `F#m`, a web address without `https://`, `n/a` and `-` as not known (not in a title), tags separated by `;` or `,`, and the length `3:45` that a spreadsheet turned into `03:45:00`. Up to two hours such a length is kept as written, because `1:05:00` can be meant. Where a reading could be wrong (a length, a key such as `AM`, a comma followed by a space) the row says so.
- BR-20.4 **Review.** Nothing is saved before the member presses *Add n songs*. Each song is **New**, **Possible duplicate**, **Duplicate** or **Needs fixing**, with the reason: the message of the add-song form for a wrong value, a link to the song it looks like, or the line it repeats.
- BR-20.5 **Look-alikes** are searched among all songs of the band, archived ones included, and among the earlier songs of the list. *Duplicate*: same title and same artist (or none on both sides). *Possible*: everything else BR-03.1 calls a likely duplicate (another version, one side without an artist), and also the same title by another artist, another spelling or spacing (one letter from five letters on, two from ten on; different numbers are never a misspelling) and titles that share the part before or after a dash or colon ("Tum Hi Ho - Aashiqui 2", "Ed Sheeran - Perfect").
- BR-20.6 **Choosing.** New songs are ticked, others are not; a song that needs fixing cannot be ticked. *Select all* (of the songs shown), *Select all except duplicates*, a filter per status with its count, and *Remove duplicates from list*. What was taken out of the list can be put back; the Songbook is never touched. A ticked duplicate is added as a song of its own.
- BR-20.7 **Saving.** All checks are repeated on the server. A song that turns out invalid, or that looks like a song the member was not shown, is left out and reported; the others are added in one transaction, in the order of the list, with the member as the one who added them. Sending the same request twice adds nothing twice. The activity log gets one line with the number of songs.
- BR-20.8 **Correcting.** Every value of a song can be edited in the review; the song is then judged as if it were new. When songs are taken out or put back, the others are checked again if that can change anything: this never ticks a song, and unticks one only when it is judged worse or looks like a song the member was not shown.
- BR-20.9 **Limits.** 60 checks a minute and 20 uploads in 10 minutes per member.
- BR-20.10 **Leaving.** The list is kept in the browser tab until the songs are added or the list is discarded, and is offered again only to the same member. A list is never replaced or discarded without asking, and closing the tab asks first.
- BR-20.11 Not part of an upload: chord sheets, playlists, changing songs the band already has, and undoing an upload.

**AC**
- AC-20.1 Given `Title;Singer;Key` as first line and `Perfect;Ed Sheeran;g` as second, the review shows "Perfect" by Ed Sheeran in G.
- AC-20.2 Given the band has "Perfect" by Ed Sheeran, a list with "perfect / ed sheeran", "Perfect (Live) / Ed Sheeran", "Perfect" without artist, "Perfect / Fairground Attraction" and "Perfekt / Ed Sheeran" shows the first as *Duplicate* and the others as *Possible duplicate*, none of them ticked.
- AC-20.3 Given a song with the link `javascript:alert(1)`, it needs fixing and cannot be added, in the review or by a request made by hand.
- AC-20.4 Given somebody adds "Hello" by Adele while a list with it is under review, saving leaves it out, says so, and adds the others.
- AC-20.5 Given the answer to *Add* is lost, pressing it again adds no song a second time.
- AC-20.6 Given two members upload the same 500 songs at the same moment, 500 songs are added.
- AC-20.7 Given a signed-out caller, both operations answer `UNAUTHENTICATED` and nothing changes.
