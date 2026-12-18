---
status: accepted
date: 2026-12-18
decision-makers: project owner
---

# Personal playlists: owned by one member, referencing the band's songs

## Context and Problem Statement

Members want their own lists of songs: what to practise this week, a set for a gig of their own, the songs they sing. Until now the only ordered list was an event's setlist, which the whole band sees, votes on and records plays against. A member who used an event as a private list put it on everybody's Home page and into the band's play statistics. The owner asked for personal playlists (FR-19) with three conditions: the band's songs are reused, not copied; what happens in a personal playlist does not change the band's play statistics; and the feature ships as an update to a database that is in use.

This is the first data in the app that belongs to one member and not to the band, so it needs a rule the authorisation model ([ADR-0005](0005-authorization-model.md)) does not have yet.

## Decision Drivers

* Private means private: nobody else, an admin included, sees a member's playlists in the app
* No copies of songs, and no second source of play history ([ADR-0006](0006-song-suggestion-performance-separation.md))
* An update that is safe on a live database
* Keep the interface quiet (spec 03, visual language)

## Considered Options

* New tables for playlists and their entries, owned by a member, referencing `songs`
* A "private" flag on events, reusing setlists
* One "favourites" mark per member and song, shown as a Songbook filter
* Personal tags on songs

## Decision Outcome

Chosen option: "New tables owned by a member", because it is the only option that keeps the band's events and statistics untouched by construction and still gives several ordered lists per member.

* **Two tables** (migration `0009`, additive): `playlists` (band, owner, name) and `playlist_items` (playlist, song, position, optional note). An entry references a song of the same band through the composite key; a song is in a playlist at most once.
* **Ownership is a filter, not a role.** The two roles stay as they are: every playlist operation is open to any member. The service then reads and writes only rows whose `owner_id` is the caller. Someone else's playlist is answered with `NOT_FOUND`, exactly like one that does not exist, so the answer never tells whether it exists. This holds for admins too.
* **Statistics cannot be affected.** Play counts and history are derived from `setlist_items` joined to `events` and from nothing else. Playlists have no "played" state at all.
* **No activity log entries.** The activity log belongs to the band, and a summary such as "added a song to Practice" would show a private playlist's name to everyone once the log is displayed.
* **Real deletion.** Deleting a playlist deletes its entries. [ADR-0012](0012-archive-instead-of-delete.md) archives things that carry the band's history; a playlist carries none and belongs to one person. Songs are never deleted by this.
* **In the backup.** The JSON export (format version 4) contains every member's playlists, because a restore that dropped them would lose members' work. So the admin who downloads the file can read their names and contents there. The export text in Settings and the guides say so. Version 1 to 3 files still restore, with no playlists.
* **Limits:** 30 playlists per member and 200 songs per playlist, so the lists need no paging and the free database stays small.
* **Play view:** a sheet opened from a playlist steps through it like a setlist (`?list=`). The address carries only the playlist's id; for anyone but its owner the sheet simply opens on its own.
* **Navigation:** *Playlists* sits with Members and Profile, not in the band's three main destinations.
* **Nothing left behind in the browser.** The "list you came from" that a song page uses for previous and next is kept in the browser tab. For a playlist it carries a neutral label, not the playlist's name, and the pages before sign-in clear it, so the next person to sign in on a shared computer is not shown someone else's playlist.

### Consequences

* Good, because the band's pages are unchanged: Home, Events, the Songbook's play numbers and the exports of songs and performances read nothing new.
* Good, because the migration only creates tables; the previous release keeps working on the migrated database.
* Bad, because a song has to be in the band's Songbook before it can go into a playlist, so songs one member practises alone appear in everyone's Songbook.
* Bad, because "private" stops at the backup file and at anyone with direct access to the database.
* Neutral: a deactivated member's playlists are kept and are there again if the member is reactivated (as with all their other records, BR-02.4).

### Confirmation

`src/test/playlists.test.ts` calls every operation as the owner, a bandmate, an admin and a member of another band and expects `NOT_FOUND` for all but the owner; it also checks that a song in a playlist has zero plays and that nothing is written to the activity log. `src/test/authz.matrix.test.ts` covers the operations by role, and `src/test/backup.test.ts` the round trip and version 3 files.

## Pros and Cons of the Options

### A "private" flag on events

* Good, because setlists, reordering and the play view exist already.
* Bad, because every query that reads events (Home, next event, statistics, exports, votes) would need a new condition, and one missed condition leaks a private list or counts a practice as a performance.

### Favourites as a Songbook filter

* Good, because it is one small table and no new screen.
* Bad, because it is one unordered list per member; the request is for several, in an order.

### Personal tags

* Bad, because tags are the band's, limited to ten per song, and have no order.
