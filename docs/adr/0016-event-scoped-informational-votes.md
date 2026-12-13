---
status: accepted
date: 2026-12-09
decision-makers: project owner
amends: ADR-0006
---

# Event-scoped, informational votes instead of a Suggestions board

## Context and Problem Statement

The first spec (v0.2, following `idea.md`) had a central Suggestions section: general and event-specific suggestions, a status workflow (open → shortlisted → accepted/declined → added to setlist), per-member votes, and comments. The owner decided (v0.3) that this is too much for now: votes should exist **only on songs that have been added to an event's list**, members may choose to vote there, and the votes are **for viewing only**.

## Decision Drivers

* Keep the first release small and usable (G-1, G-4)
* One place to look: the event's setlist
* Nothing should depend on votes yet (no premature workflow)
* Keep the option to grow (e.g. use votes later) without a rewrite

## Considered Options

* Keep the Suggestions board (v0.2)
* Votes attached to **setlist items**, informational only
* No votes at all

## Decision Outcome

Chosen: **votes attached to setlist items, informational only.**

* Remove: the Suggestions page/nav item, general suggestions, suggestion statuses, comments, the `suggestions`, `suggestion_votes` and `suggestion_comments` tables, "Needs your vote" on Home.
* Adding a song to an event's setlist **is** the proposal ([FR-07](../spec/01-functional-requirements.md#fr-07-setlists--mvp)).
* Add `setlist_item_votes` (`interested` / `not_interested`, unique per `(setlist_item_id, user_id)`, cascade delete with the item). A member sets/changes/clears only their own vote; everyone sees every active member's vote on the event page ([FR-04](../spec/01-functional-requirements.md#fr-04-event-song-votes-view-only--mvp)).
* Votes are read only by the event page and the export. They never alter status, order, readiness, Home, filters or statistics. Voting is possible only on `planned` items of `planning`/`confirmed` events.
* The song/setlist-item/performance separation of [ADR-0006](0006-song-suggestion-performance-separation.md) remains; only its *Suggestion* concept is dropped.

### Consequences

* Good: far less UI, fewer tables and operations (3 FRs simplified, 1 nav item gone), one place for planning.
* Good: votes automatically scoped to the event and its history; same song in two events has independent votes.
* Bad: no way to float a song for "someday" without putting it in an event setlist (the Songbook with status `New`/`Learning` serves as the wishlist).
* Bad: no discussion thread; discussion stays in the band's chat for now.
* Neutral / follow-up: if a board or decisions return, add them as a new feature module ([recipe](../guides/adding-a-feature.md)); votes already carry the right keys. Backlog items are listed in the [roadmap](../spec/07-roadmap-and-traceability.md#backlog-not-scheduled).

### Implementation notes (M4)

* Votes are stored in `setlist_item_votes` with a composite foreign key to the setlist item (cascade) and a unique key per `(setlist_item_id, user_id)`. Changing a vote is an upsert; clearing deletes the row.
* The action takes no user id: the voter is the signed-in caller. Votes of deactivated members are neither shown nor counted but stay in the table.
* Vote changes are written to the activity log (`vote.cast`, `vote.cleared`) in the same transaction, as FR-13 requires. They stay informational: nothing but the event page, the export and that log reads them. (M4 first left them out; M6 added them.)

### Confirmation

Service tests: votes change nothing else (AC-04.3), own-vote-only (AC-04.5), rejected on completed events/played items (AC-04.4), cascade delete (AC-04.6); schema contains no suggestion tables.
