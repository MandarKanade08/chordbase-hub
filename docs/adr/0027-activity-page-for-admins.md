---
status: accepted
date: 2026-12-25
decision-makers: project owner
---

# The activity log is shown on a page for admins, not as a feed for everyone

## Context and Problem Statement

Every change to a band's data has been written to `activity_events` since the first release, in the same transaction as the change ([FR-13](../spec/01-functional-requirements.md#fr-13-activity-recording-and-the-activity-page--mvp-record-page-built)). Nothing showed it. The specification planned a feed on Home for all members in Phase 2. The owner asked instead for a page on which the band's owner can see the activity log.

## Decision Drivers

* The log names people: who voted how, who changed a role, who downloaded a backup
* Home stays about what to play next, without a stream of events
* It must work on the data that is already there, without a migration
* Only two roles exist ([ADR-0005](0005-authorization-model.md)); "the owner" is an admin

## Considered Options

* A page for admins that lists the whole log
* A feed on Home for all members, as planned
* A feed for all members with the sensitive kinds of entry left out
* A new "owner" role for whoever created the band

## Decision Outcome

Chosen option: "A page for admins that lists the whole log", because it is what was asked for, needs no rule about which entries are fit for everyone, and adds no role.

* **One read operation**, `activity.list`, admin only, in a small feature of its own (`src/features/activity`). It lists the caller's band, newest first by time and then id (several entries can share an instant), 50 to a page, optionally narrowed to one area by the first part of the verb.
* **The sentence shown is the one stored** when the change happened. It is a snapshot: it still reads correctly after a song is renamed or a member leaves.
* **Read only.** Opening the page writes nothing, not even to the log.
* **No migration.** The table, its index on band and time, and its rows exist since migration `0002`; the page shows the band's history from the day it ships.
* **Personal playlists do not appear**, because nothing about them was ever logged ([ADR-0024](0024-personal-playlists.md)). Starting an event from a playlist logs the event and its number of songs, not the playlist.

### Consequences

* Good, because an admin can answer "who removed that song from Friday's setlist?" without asking around.
* Good, because members' votes and admins' backups are not broadcast to the whole band.
* Bad, because members do not get the "what is new" view the Phase 2 feed would have given them. If that is wanted later it should be a separate, deliberately limited list (songs added, events created), not this page opened up.
* Neutral: "the band owner" in the request is every admin. A band with two admins has two people who see the log.

### Confirmation

`src/test/activity-list.test.ts` (order, areas, paging without repeats, another band's entries and personal playlists never shown, reading writes nothing) and `src/test/authz.matrix.test.ts` (refused to members and anonymous callers).

## Pros and Cons of the Options

### A feed on Home for everyone

* Good, because every member sees what changed without being told in a chat.
* Bad, because the log as recorded includes how each member voted and who exported the data; showing it to all needs rules that were not asked for.

### A filtered feed for everyone

* Good, because it could show only harmless entries.
* Bad, because "harmless" has to be decided verb by verb and kept right as verbs are added; a mistake leaks.

### An owner role

* Bad, because it is a third role for one page, and the band could lose access to its own log when that one person leaves.

## More Information

Replaces the "P2 feed UI" of FR-13. Re-evaluate if the band asks for a members' view of recent changes.
