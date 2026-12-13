---
status: accepted
date: 2026-12-13
decision-makers: project owner
---

# Remove the song status (New / Learning / Ready) and the readiness built on it

## Context and Problem Statement

Every song carried a status, New, Learning or Ready ([ADR-0006](0006-song-suggestion-performance-separation.md)), that members were expected to keep up to date. The owner judged that it would not be maintained in practice, and a status nobody updates is worse than none. Three other things were built on it: the event **readiness** count ("8/12 ready"), the **Learning** list on Home and the status tabs of the Songbook. The owner was asked what should happen to those and chose to remove all of it and show how often a song was played instead.

## Decision Drivers

* Show only information that stays true without anyone maintaining it
* Derive, don't store (spec 04, principle 2)
* Keep the interface quiet (spec 03, visual language)

## Considered Options

* Remove the status and everything built on it; delete the stored values
* Hide it in the interface but keep the column
* Keep it only where it is used for planning (event readiness)

## Decision Outcome

Chosen option: "Remove the status and everything built on it", because a hidden column is dead data that every later change has to carry, and readiness without a maintained status would show a number nobody can trust.

* `songs.status` and the `song_status` type are dropped (migration `0006`). **The stored values are deleted for good.** The operation `songs.setStatus` no longer exists.
* Song rows say how often and when the song was played, a number derived from setlists (FR-09), or "Not played yet". The Songbook keeps its play-based filters and sorts (never played, not played in N days, most played).
* Events show the number of songs in the setlist. There is no readiness count or bar.
* Home's second section is **Recently added** (the eight newest songs) instead of Learning.
* The export (version 2) has no song status; restore ignores it in version 1 files.

### Consequences

* Good, because nothing on a list depends on members remembering to update a flag.
* Good, because one concept, one operation, one filter and one column fewer.
* Bad, because the band can no longer mark a song as "still being learned". If that need returns, a tag (for example `learning`) does it today without any new feature: tags are already filterable.
* Bad, because existing status values are lost. Accepted by the owner; take an export first if they matter (spec 04, migrations: destructive changes need an ADR and an export).

### Confirmation

Tests assert that songs, setlist rows, events, Home and the export carry no status or readiness (`service.test.ts` of songs and events, `home.test.ts`, `backup.test.ts`).

## More Information

Amends [ADR-0006](0006-song-suggestion-performance-separation.md) (which defined the status as "readiness only"). Retires BR-03.4 and BR-07.7; changes FR-10.
