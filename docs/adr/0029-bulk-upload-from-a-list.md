---
status: accepted
date: 2026-12-29
decision-makers: project owner
---

# Bulk upload: a pasted list or CSV file, reviewed in the browser, no public API and no library

## Context and Problem Statement

Members have their own lists of songs, in a spreadsheet or made by an AI tool, and want them in the Songbook with whatever details they have (FR-20). Today songs are added one at a time; the only list that can be added at once is the starter songbook (BR-03.12). The first idea was an API with short-lived keys, so that a script or an AI tool could upload.

## Decision Drivers

* Usable by every member, not only by those who can call an API
* The Songbook stays free of accidental duplicates (BR-03.1), although list data is messy: missing artists, other spellings, film names in titles
* Nothing enters the band's data unseen, least of all links or keys an AI tool made up
* No new way into the app that has to be secured and kept stable ([ADR-0015](0015-server-actions-and-service-layer.md))
* An update that is safe on a site in use

## Considered Options

* A page that takes a pasted list or a CSV file, then a review screen
* A public API with keys valid for 15 minutes
* The same page, with the list under review stored in the database

## Decision Outcome

Chosen option: "A page that takes a pasted list or a CSV file, then a review screen". It covers people and AI tools alike (their output is pasted), and the member who uploads decides about every doubtful song.

* **The list is read in the browser** and lives in that browser tab until the member adds the songs. No table, no migration, nothing to clean up. It is kept in the tab's `sessionStorage`, marked with the member it belongs to, so that leaving the page does not lose it.
* **The server judges twice.** `songs.checkImport` says what is wrong with each song and what it looks like; `songs.import` repeats all of it before saving, under a lock. Both are Server Actions over the service layer, with the same validation as the add-song form.
* **What the member saw goes with the request.** For a look-alike that is added anyway, the browser sends the ids of the songs shown beside it. A look-alike that is not among them was added in the meantime, and the song is left out and shown again. The same rule makes a repeated request harmless: the songs of the first one are look-alikes nobody has seen.
* **A wider look for duplicates than BR-03.1**, in a module of its own (`import-match.ts`): spelling, spacing, another artist, a name after a dash. It only sorts songs into *duplicate* and *possible duplicate* for a person to decide; the rule for adding one song is unchanged.
* **Our own CSV reader** (`src/lib/csv`), about a hundred lines, tested, linear in the length of the text. A library would be the first dependency for reading files ([ADR-0018](0018-dependency-supply-chain-policy.md)). Workbooks (`.xlsx`) are not read: that is a zip of XML and a much larger surface; copying the cells does the same.
* **Limits:** 500 songs and 800 kB per list, which fits the 1 MB a Server Action accepts by default; 60 checks a minute and 20 uploads in 10 minutes per member.

### Consequences

* Good, because there is no key to leak, no public contract and no migration.
* Good, because an API can be added later over the same two operations.
* Bad, because an upload cannot run unattended.
* Bad, because there is no undo: an admin archives a wrong upload song by song. The review is the protection.
* Bad, because duplicates across scripts are not found: "तुम ही हो" and "Tum Hi Ho" are two songs to the app.
* Neutral: chord sheets, personal playlists and changes to existing songs are not part of an upload.

### Confirmation

`src/features/songs/import*.test.ts` and `src/lib/csv/csv.test.ts`; `src/test/authz.matrix.test.ts` covers the two operations by role. One test sends the same request twice, one uploads the same full list twice at once.

## Pros and Cons of the Options

### A public API with short-lived keys

* Good, because scripts and agents can upload without a person copying anything.
* Bad, because most members and most AI chats cannot call it, and a review is needed all the same.
* Bad, because keys, their storage, rate limits and a stable contract come with it.

### The list under review stored in the database

* Good, because a review could be continued on another device.
* Bad, because it needs a table, a migration on a live database and a clean-up for lists nobody finishes ([NFR-12](../spec/02-non-functional-requirements.md) rules out scheduled jobs).

## More Information

Revisit an API when a member actually has an automation that would use it.
