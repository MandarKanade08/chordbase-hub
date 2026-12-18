# 03 — Screens and UX

Status: Draft v0.3. Behaviour per screen, mapped to requirements. Visuals follow the short [visual language](#visual-language) below, built on Tailwind + shadcn/ui conventions.

## Navigation

| Viewport | Pattern |
|---|---|
| Mobile (< 768 px) | Bottom bar, 3 items: **Home · Songbook · Events**. Playlists/members/profile/help/settings in a top-right avatar menu. A round **+** button docked at the end of the bottom bar (so it never covers the controls at the right edge of list rows) opens: *Add a song · Create an event*. |
| Desktop (≥ 768 px) | Left sidebar with the same 3 items + secondary (Playlists, Members, Profile, Help, Band settings for admin). **+ New** button in the header with the same two actions. |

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
| `/songs/[id]` | Song detail + history | FR-03, FR-09 | Member |
| `/songs/[id]/sheet` | Chord sheet, play view: no navigation, auto-scroll | FR-18 | Member |
| `/songs/[id]/sheet/edit` | Chord sheet editor with live preview | FR-18 | Member |
| `/playlists` | The member's own playlists; create one | FR-19 | Member (own only) |
| `/playlists/[id]` | One playlist: songs in order, add from the Songbook, rename, delete | FR-19 | Owner (anyone else: not found) |
| `/events` | Upcoming / Past tabs | FR-06 | Member |
| `/events/new` | Create event | FR-06 | Member |
| `/events/[id]` | Event: setlist, votes, performance recording | FR-04, FR-06–FR-08 | Member |
| `/members` | Member list (+ admin actions) | FR-02 | Member |
| `/profile` | My profile (name, picture, instruments, bio), sign-in details, password | FR-02 | Member |
| `/settings` | Band settings, archive, export | FR-12 | Admin |
| `/api/health` | Health check | NFR-17 | Public (no data) |
| `/api/export/json`, `/api/export/csv` | Data export | FR-12 | Admin |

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

Below the groups: the song form (title required; "More details": artist, chords/YouTube/Spotify links, genre, tags, preferred key, status, notes). The duplicate prompt (BR-03.1: *Use existing* / *Add anyway*) appears on Save if a likely duplicate exists. If online search is unavailable: inline message "Online search unavailable — you can still add it manually"; nothing else changes. Nothing is saved until the member confirms.

### Song detail (`/songs/[id]`)
Header (title, artist), link buttons (Chords / Lyrics / YouTube / Spotify; without a chords link, **Find chords** searches the band's chord site for the song name, a second link narrows the search by the first-named artist, and a one-field form saves the address found; **Find lyrics** and its form work the same way with a web search, BR-03.8 to BR-03.11), stats strip (preferred key, times played, last played, added by), notes, derived stats (previous keys, longest gap), history list (event, date, actual key, notes), "Add to event…" action, Edit, Archive (admin).


### Chord sheet (`/songs/[id]/sheet`, `/songs/[id]/sheet/edit`)
- **Editor** (inside the normal frame): a row of optional details (key, capo, tempo, note), a large plain text box in a fixed-width font that does not wrap, a character count, and beside it (below it on a phone) *How the band sees it*, updated while typing. One short help line explains `# Part`, `[Chorus]` and chord lines. **Save sheet** opens the play view; with the text emptied the button reads **Remove sheet**.
- **Play view** (its own frame, nothing else on screen): a slim top bar with close, the song's title and **Edit**; the details; the sheet. A bar fixed to the bottom holds **Scroll / Pause**, slower and faster with the speed between them, smaller and larger text, and back to the top; every control keeps the 44 px tap target and all of them fit a 360 px wide phone. There is half a screen of space after the last line so it can travel up the screen.
- The first button on the song page is **Chord sheet** (primary) when the song has one, otherwise **Write chord sheet**.

### Playlists (`/playlists`, `/playlists/[id]`)
- **My playlists:** the member's playlists by name with their song count, and one field to name a new one. The page says that only the member sees them.
- **A playlist:** numbered rows with title, artist, the member's note and the same links as a setlist row (*Sheet* first); up and down buttons, and a panel per row for the note and *Remove from playlist*. **Play through** opens the first song in the play view. *Add songs* searches the Songbook by title or artist (ten matches, *Add* beside each, *In this playlist* for those already there) and points to *Add a song* for anything not in the Songbook. *Rename or delete* is a closed disclosure at the bottom; delete asks first.
- **On a song's page:** *Your playlists* names the playlists that hold the song and adds it to another with one select and a button.

### Events (`/events`)
Tabs **Upcoming** and **Past**. Event card: name, type, date, venue, status badge, number of songs. Create/edit in a form (name, type, date-time, venue, description).

### Event detail (`/events/[id]`)
Two modes in one screen, both always available:
- **Plan**: setlist list with drag handle + up/down buttons, planned key picker, plan notes, "played before" info, **Chords / Lyrics / YouTube / Spotify buttons on each row** (Find chords / Find lyrics while no link is saved), remove; **Add song** opens the unified search; song count; status control. Each row also shows the **vote strip**: a chip per active member (initials + thumbs-up / thumbs-down / —, full name and vote as text for assistive technology) and the totals, shown on the two buttons for *your* vote (tap again to clear) plus "1 not voted". Key, notes and remove sit behind one button per row, so a row stays short. Votes are for information only; nothing changes when they are cast. Voting buttons are disabled (votes still visible) when the event is completed/cancelled or the item is played/skipped.
- **Record**: per item segmented control *Planned / Played / Skipped*; when Played: actual key (defaults to planned), notes; "Add song that wasn't planned"; "Mark event completed".
Mode defaults to Record when the event date has passed, otherwise Plan.

On a 360 px screen the row collapses to: position + title/artist, key, status; links and vote strip below; controls are ≥ 44 px.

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
