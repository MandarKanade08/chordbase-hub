# 03 — Screens and UX

Status: Draft v0.3. Behaviour per screen, mapped to requirements. Visuals follow the short [visual language](#visual-language) below, built on Tailwind + shadcn/ui conventions.

## Navigation

| Viewport | Pattern |
|---|---|
| Mobile (< 768 px) | Bottom bar, 3 items: **Home · Songbook · Events**. Playlists/members/profile/help (and, for admins, activity and settings) in a top-right avatar menu. A round **+** button docked at the end of the bottom bar (so it never covers the controls at the right edge of list rows) opens: *Add a song · Upload many songs · Create an event*. |
| Desktop (≥ 768 px) | Left sidebar with the same 3 items + secondary (Playlists, Members, Profile, Help; Activity and Band settings for admin). **+ New** button in the header with the same actions. |

Global rules: always show the band name; always provide a way to reach the next event (Home card, and a "Next: Friday Jam" chip in the header on desktop); every action shows success/error feedback within 1 s; dark and light themes (follows system).

## Route map

| Route | Screen | FR | Auth |
|---|---|---|---|
| `/setup` | First-run setup | FR-01 | Only when zero users |
| `/login` | Sign in with a login ID or an email | FR-01 | Public |
| `/help` | The member guide: every feature, step by step (BR-02.8) | FR-02 | Public |
| `/join/[token]` | Accept invite | FR-02 | Public (valid token) |
| `/reset/[token]` | Set new password | FR-02 | Public (valid token) |
| `/` → `/home` | Home | FR-10 | Member |
| `/songs` | Songbook list | FR-03 | Member |
| `/songs/new` | Add song: quick add from a chords link, unified search + form (also a sheet from `+`) | FR-03, FR-14 | Member |
| `/songs/bulk` | Bulk upload: paste a list or choose a CSV file, then review | FR-20 | Member |
| `/songs/[id]` | Song detail + history | FR-03, FR-09 | Member |
| `/songs/[id]/sheet` | Chord sheet, play view: no navigation, auto-scroll | FR-18 | Member |
| `/songs/[id]/sheet/edit` | Chord sheet editor with live preview | FR-18 | Member |
| `/playlists` | The member's own playlists; create one | FR-19 | Member (own only) |
| `/playlists/[id]` | One playlist: songs in order, add from the Songbook, rename, delete | FR-19 | Owner (anyone else: not found) |
| `/events` | Upcoming / Past tabs | FR-06 | Member |
| `/events/new` | Create event, optionally starting from an earlier setlist or an own playlist (`?from=event:<id>` / `playlist:<id>` preselects it) | FR-06 | Member |
| `/events/[id]` | Event: setlist, votes, performance recording | FR-04, FR-06–FR-08 | Member |
| `/members` | Member list (+ admin actions) | FR-02 | Member |
| `/profile` | My profile (name, picture, instruments, bio), sign-in details, password | FR-02 | Member |
| `/activity` | The activity log: who changed what, newest first | FR-13 | Admin |
| `/settings` | Band settings, archive, export | FR-12 | Admin |
| `/api/health` | Health check | NFR-17 | Public (no data) |
| `/api/export/json`, `/api/export/csv` | Data export | FR-12 | Admin |
| `/api/events/[id]/calendar` | The event as a calendar file (BR-06.7) | FR-06 | Member |
| `/manifest.webmanifest`, `/icon-*.png`, `/apple-touch-icon.png` | What a phone needs to keep the site on its home screen (BR-15.1) | FR-15 | Public (no data) |

There is intentionally **no** suggestions page and **no** rehearsal page ([ADR-0016](../adr/0016-event-scoped-informational-votes.md), scope change C-3/C-4).

## Screen behaviour

### Home (`/home`)
Sections in order: Next event, Recently added, Recently played, Quick actions, Needs wrap-up (conditional). Empty states: "No upcoming event — Create one", "No songs yet", etc. Never blank. No votes on Home.

### Songbook (`/songs`)
- Search box (debounced 250 ms, URL-synced `?q=`), filter chips: status, genre, tag, "Never played", "Not played in 30/90/180 days"; sort menu. The Songbook list searches **only** the band's songs; online search lives in the add-song flow.
- Each row: title, artist, "Played 4× · last Nov 21" or "Not played yet", genre, tags. Tap → detail. There is no status badge and no status tabs ([ADR-0021](../adr/0021-remove-song-status.md)). Beside it, without opening the song: **Chords** (or **Find chords** when no link is saved), **Lyrics** once a lyrics link is saved, a **listen** link (YouTube, else Spotify; wider screens), and a one-tap **add to the next event** button that turns into a tick once the song is in that setlist. `/` puts the cursor in the search box.
- **Stepping through songs.** A song opened from a list (a Songbook page with its filters, an event's setlist, a list on Home) shows *n of m* with **previous / next** for that list, and its back link returns to that exact list. The left and right arrow keys do the same. The list is remembered in the browser tab only; a song opened directly just links back to the Songbook.
- Empty state: "Your Songbook is empty — add the first song".

### Add song / unified search (`/songs/new`, also used by the event's "Add song")
One search box at the top, three result groups below it:
1. **In your Songbook** — appears immediately (≥ 2 chars). Tap to use the existing song (in the event flow: adds it to the setlist; in the Songbook flow: opens it).
2. **From MusicBrainz** — loads after ≥ 3 characters (500 ms debounce) or Enter, with a skeleton/spinner; shows title, artist, release year; candidates already in the Songbook are labelled "In Songbook". Tap to prefill the form below.
3. **Add manually** — always visible; uses the typed text as the title.

Below the groups: the song form (title required; "More details": artist, chords/lyrics/YouTube/Spotify links, genre, tags, preferred key, length, notes). An online result shows its length when the catalogue knows it, and choosing it prefills the length. The duplicate prompt (BR-03.1: *Use existing* / *Add anyway*) appears on Save if a likely duplicate exists. If online search cannot be answered: an inline message says that it is not working and **why** in one sentence, then that the song can still be added manually, and under it the technical code of the failure in small type (BR-14.8); nothing else changes. Nothing is saved until the member confirms.

### Bulk upload (`/songs/bulk`)
Reached from **Bulk upload** beside *Add song* in the Songbook and from **+**. Three steps on one page:
1. **List.** One text box, *Review songs* (primary) and *Choose CSV file*, which fills the box. Below: *How to write the list* with rules, an example, the table of columns, *Download template* and *Copy headings*. A list left in this tab is offered at the top (*Continue / Discard*). A problem with the list is said under the box; the text stays.
2. **Review.** The number of songs found, notes about the list, filters with counts (only those that have songs), *Select all*, *Select all except duplicates*, *Remove duplicates from list* (with *Put back*). A row has its tick, title, status as dot and word, all values in up to two lines, the reason below, and buttons to edit (opens in place, the cursor in the first wrong value) and to take it out of the list. Links to songs open in a new tab. A bar at the bottom, above the phone's navigation, says how many are selected and holds *Add n songs* and *Start over* (asks first).
3. **Done.** How many were added, what was left out and why; *Open Songbook*, *Review the n not added*, *Upload another list* (asks first while songs are left).

### Song detail (`/songs/[id]`)
Header (title, artist), link buttons (Chords / Lyrics / YouTube / Spotify; without a chords link, **Find chords** searches the band's chord site for the song name, a second link narrows the search by the first-named artist, and a one-field form saves the address found; **Find lyrics** and its form work the same way with a web search, BR-03.8 to BR-03.11), stats strip (preferred key, times played, last played, added by), notes, further facts (length, genre, tags, previous keys, longest gap), history list (event, date, actual key, notes), "Add to event…" action, Edit, Archive (admin).


### Chord sheet (`/songs/[id]/sheet`, `/songs/[id]/sheet/edit`)
- **Editor** (inside the normal frame): a row of optional details (key, capo, tempo, note), a large plain text box in a fixed-width font that does not wrap, a character count, and beside it (below it on a phone) *How the band sees it*, updated while typing. One short help line explains `# Part`, `[Chorus]`, chord lines, and that a ChordPro sheet (`[Am]Hello [G]world`) can be pasted as it is; a pasted sheet that states its key, capo or tempo fills those fields while they are empty (BR-18.13). **Save sheet** opens the play view; with the text emptied the button reads **Remove sheet**.
- **Play view** (its own frame, nothing else on screen): a slim top bar with close, the song's title and **Edit**; the details; one line of quiet controls (transpose; the switch **Wrap lines**; the switch **Shapes**; with *Keys* on a sheet with a capo, the switch **As it sounds**, off to begin with; and, for a song with a length, the switch **Fit to m:ss**; a switch that is on is filled and carries a tick); the sheet. With *Wrap lines* on, lines break at the screen's edge with every chord over its place (BR-18.11); with *Fit* on, the speed buttons rest and show a timer in place of the speed (BR-18.12). A bar fixed to the bottom holds **Scroll / Pause**, slower and faster with the speed between them, smaller and larger text, and back to the top; every control keeps the 44 px tap target and all of them fit a 360 px wide phone. There is half a screen of space after the last line so it can travel up the screen.
- **Chord shapes** (BR-18.14): on a wide screen a column at the right edge, *Chords*, with the switch *Guitar / Keys* and a picture per chord; it stays in place while the sheet scrolls and scrolls by itself. On a phone the same pictures are one row above the sheet that scrolls sideways. A tapped chord is marked in the sheet and opens a card with its picture, its notes and *1 of 3* for the other guitar shapes: at the foot of the column, or on a phone directly above the bottom bar, over the sheet, so nothing moves. Pictures use the one ink colour; a keyboard keeps its black and white in both themes.
- The first button on the song page is **Chord sheet** (primary) when the song has one, otherwise **Write chord sheet**.

### Playlists (`/playlists`, `/playlists/[id]`)
- **My playlists:** the member's playlists by name with their song count, and one field to name a new one. The page says that only the member sees them.
- **A playlist:** numbered rows with title, artist, the member's note and the same links as a setlist row (*Sheet* first); up and down buttons, and a panel per row for the note and *Remove from playlist*. **Play through** opens the first song in the play view. *Add songs* searches the Songbook by title or artist (ten matches, *Add* beside each, *In this playlist* for those already there) and points to *Add a song* for anything not in the Songbook. *Rename or delete* is a closed disclosure at the bottom; delete asks first. The header line adds the length of the songs ("12 songs · 48 min", BR-07.8), and one sentence under the list links to *Create an event from this playlist* (BR-06.6).
- **On a song's page:** *Your playlists* names the playlists that hold the song and adds it to another with one select and a button.

### Events (`/events`)
Tabs **Upcoming** and **Past**. Event card: name, type, date, venue, status badge, number of songs. Create/edit in a form (name, type, date-time, venue, description). The create form ends with **Start the setlist from**: nothing, one of the band's 20 latest events that have songs, or one of the member's own playlists (BR-06.6); the field is left out while there is nothing to start from.

### Event detail (`/events/[id]`)
Under the header, one row of quiet outline buttons (BR-06.6, BR-06.7): **Copy setlist** (turns to *Copied*; if the browser refuses, the text appears in a box to select), **Share** (touch devices only), **Add to calendar** (a file download) and **Use this setlist again** (only with songs). None changes anything.

Two modes in one screen, both always available:
- **Plan**: setlist list with drag handle + up/down buttons, planned key picker, plan notes, "played before" info, **Chords / Lyrics / YouTube / Spotify buttons on each row** (Find chords / Find lyrics while no link is saved), remove; **Add song** opens the unified search; song count with the length of the set where songs have lengths ("8 songs · 34 min", or "over 34 min" while some have none, BR-07.8); a song's own length on its row; status control. Each row also shows the **vote strip**: a chip per active member (initials + thumbs-up / thumbs-down / —, full name and vote as text for assistive technology) and the totals, shown on the two buttons for *your* vote (tap again to clear) plus "1 not voted". Key, notes and remove sit behind one button per row, so a row stays short. Votes are for information only; nothing changes when they are cast. Voting buttons are disabled (votes still visible) when the event is completed/cancelled or the item is played/skipped.
- **Record**: per item segmented control *Planned / Played / Skipped*; when Played: actual key (defaults to planned), notes; "Add song that wasn't planned"; "Mark event completed".
Mode defaults to Record when the event date has passed, otherwise Plan.

On a 360 px screen the row collapses to: position + title/artist, key, status; links and vote strip below; controls are ≥ 44 px.

### Activity (`/activity`, admin)
Title, one line saying what it is and that only admins see it, then link tabs **All · Songs · Events · Votes · Members · Settings**. Below, the entries newest first, grouped by day in the band's time zone: the time and the sentence written when it happened; an entry about a song or an event is a link to it. 50 to a page with **Newer** / **Older**. Empty states: "Nothing here yet" and, for a filter, "No change of this kind has been recorded". Nothing can be changed here (BR-13.1 to BR-13.3).

### Members (`/members`), Profile, Settings
Profile: three forms. *How the band sees you*: a row of round pictures to choose from (built-in pixel drawings in the one ink colour, plus "initials"), name, instruments, bio. *Sign-in details*: login ID, optional email. *Change password*. Setup and Join ask for name, login ID, optional email and password.

Members: list with each member's picture (or initials), name, instruments, role/status and bio; admins also see login ID and email (BR-02.7). Admin sees *Invite member* (creates link, copy button, shown once), *Reset password link*, role/deactivate menu, pending invites with revoke. Settings (admin): band name, time zone, member limit, **Starter songbook** (one button with a confirm step, BR-03.12), archived songs/events with *Restore*, Export JSON/CSV.

## Interaction principles

1. One primary action per screen, reachable with the thumb.
2. Save immediately for toggles/status/votes/order; explicit **Save** for text forms; show "Saved" feedback.
3. Destructive or irreversible actions (archive, deactivate, revoke) ask for confirmation.
4. Errors are specific and recoverable ("That invite expired — ask your admin for a new link").
5. Loading uses skeletons (important for the Neon cold start and for online search).
6. Every list has an empty state with a next action.

## Visual language

Deliberately quiet, so the songs and dates are what you see ([ADR-0013](../adr/0013-mobile-first-ui.md)).

- **One ink colour.** Text, primary buttons and the selected state use the foreground colour; there is no brand accent. Colour appears only where it carries meaning: status dots (grey = upcoming, green = done, red = cancelled) and errors. A status is always a dot **and** its name, never colour alone.
- **Hairlines, not boxes.** Lists are rows separated by thin lines. A border around something is reserved for the one thing a page is about (the next event on Home) and for panels that open in place (add song, a setlist row's settings).
- **Quiet section labels.** A page has one title; sections get a small capitals label.
- **One primary action per page**, in the header; everything else is outline or text.
- **Saved at once** uses segmented controls (song status, event status, Planned / Played / Skipped) and toggles (votes); text needs an explicit **Save**.
- **Asking first.** Archive, deactivate, revoke, remove from a setlist and "complete and skip" turn into a short question with the confirming button beside it, in place; no pop-up.
- **Touch first.** Controls are at least 44 px tall on phones and get more compact from 768 px up. Inputs use 16 px text so phones do not zoom.
- Tokens live in `src/app/globals.css`; shared pieces in `src/components` (`ui/`: button, tabs, status dot; `layout/`: shell, menu, page header, empty state; `forms/`: action form, segmented form).
