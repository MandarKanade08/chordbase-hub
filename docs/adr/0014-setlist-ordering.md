---
status: accepted
date: 2026-12-09
decision-makers: project owner
---

# Setlist ordering: integer positions, deferrable unique, transactional reorder

## Context and Problem Statement

Setlists are small (≈ 5–30 items) and reordered often, possibly by two members at once. We need a correct, simple ordering scheme (FR-07, AC-07.1/07.4).

## Decision Drivers

* Always contiguous, duplicate-free order
* Simple reads (`order by position`)
* Safe under concurrent edits
* Works with plain Postgres

## Considered Options

* Integer `position` with `UNIQUE(event_id, position) DEFERRABLE INITIALLY DEFERRED`; reorder rewrites all positions in one transaction from an ordered id list
* Fractional/lexicographic ranks (LexoRank) — no rewrites
* Linked list (`next_id`)

## Decision Outcome

Chosen: **integer positions + deferrable unique + whole-list reorder.** `reorderSetlist(eventId, orderedItemIds)` locks the event's items (`SELECT … FOR UPDATE`), verifies the ids equal the current set (otherwise `CONFLICT` so a stale client refreshes), and rewrites positions 1..n in one transaction. Insert-at-position and removal renumber the tail in the same way. The unique constraint is deferred so intermediate states within the transaction are legal.

### Consequences

* Good: trivial reads, DB-enforced uniqueness, correctness under concurrency; n is tiny so rewrites are cheap.
* Bad: a concurrent reorder yields a `CONFLICT` for the loser (shown as "Setlist changed — refreshed"); acceptable.
* Neutral: Drizzle cannot declare deferrable constraints; it is added in the migration as hand-written SQL with a comment.

### Confirmation

Constraint test (duplicate position rejected), concurrency test (two parallel reorders leave a valid permutation), property-style reorder helper tests.

## Implementation notes (M4)

* Every setlist command (add, update, reorder, remove) first locks the event row (`SELECT … FOR UPDATE`), so concurrent edits of one setlist take turns. The reorder lists the event's items inside that lock and compares the sets.
* The up/down buttons and drag-and-drop both call the same whole-list reorder. A `CONFLICT` restores the previous order on screen and refreshes the page.
* The deferrable unique constraint is hand-edited in `drizzle/0004_events_setlists_votes.sql`; the test checks that it is deferrable and that duplicate positions are rejected at commit.

## More Information

Revisit if setlists grow to hundreds of items (they will not).
