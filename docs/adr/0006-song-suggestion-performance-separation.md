---
status: accepted
date: 2026-12-09
decision-makers: project owner
amended-by: ADR-0016, ADR-0021
---

# Separate Song, Suggestion and Performance; derive history

> **Amended (v0.3):** the *Suggestion* concept (and the `suggestions`, `suggestion_votes`, `suggestion_comments` tables and statuses described below) was removed by [ADR-0016](0016-event-scoped-informational-votes.md). What remains in force: a Song exists once; a setlist item holds plan **and** performance; play history is derived, never stored. Read "suggestion" below as historical.

## Context and Problem Statement

A *song*, the band's *decision to play it*, and an *actual performance* of it are different things. Conflating them (e.g. a "played" flag on the song, or one list per purpose) leads to duplicate songs, lost history and manually-maintained counters that drift.

## Decision Drivers

* A song exists once, however often it is suggested or played
* Accurate history: planned key vs actual key; same song in many events
* No stale derived fields
* One suggestion system for both general and event-specific proposals

## Considered Options

* Three concepts: `songs`, `suggestions` (+votes/comments), `setlist_items` (plan + performance); stats derived
* Single `songs` table with status flags and `last_played` columns
* Separate tables for general and event suggestions

## Decision Outcome

Chosen: **three concepts, derived stats.**

* `songs`: canonical catalogue entry; status is readiness only (`new|learning|ready`) plus `archived_at`.
* `suggestions`: proposal referencing a song; `event_id` nullable (null = general); lifecycle on the suggestion (`open|shortlisted|accepted|declined|added_to_setlist`).
* `setlist_items`: an event's slot for a song with `planned_key`, `actual_key`, `status` (`planned|played|skipped`). A *performance* is a setlist item with status `played`; the played date is the event's `starts_at`.
* Times played, last played, last key, key history and longest gap are **computed** (SQL aggregate + pure TS), never stored.

### Consequences

* Good: corrections to a performance automatically fix every statistic; no drift; the same song can appear in any number of events.
* Good: one suggestion model; event-specific is a nullable FK, not a second system.
* Bad: Songbook list needs an aggregate join; acceptable at ≤ 2,000 songs / 20,000 items with indexes (NFR-02/03). If it ever hurts, add a materialised view or cached column *derived by trigger*, behind this same read model.
* Bad: changing an event's date changes performances' dates (documented in BR-06.4).

### Confirmation

Service tests: correcting played→skipped decrements times played; editing one event's performance never affects another; DB constraints for one active suggestion per (song, event).

## Implementation notes (M5)

* Statistics are derived on read from played `setlist_items` joined to `events`, excluding cancelled events. The song page loads the song's played items and computes the numbers in a pure function (`songs/stats.ts`); the Songbook list gets times played, last played and last key from correlated sub-selects in the same query, so there is no N+1.
* The songs feature reads the two events tables with plain SQL (`songs/plays.ts`) rather than importing the events feature, which already depends on songs. The tests exercise those column names against the real migrations.
* Recording (`events/performance.ts`) refuses cancelled and archived events and clears the actual key, notes and recorder when an item goes back to planned.

## More Information

Origin: the product decision at the top of `idea.md` ("keep them as separate concepts in the data model").
