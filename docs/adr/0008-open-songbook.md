---
status: accepted
date: 2026-12-09
decision-makers: project owner
amended-by: ADR-0016
---

# Open Songbook (every song enters the Songbook)

> **Amended (v0.3):** there is no separate Suggestion concept any more ([ADR-0016](0016-event-scoped-informational-votes.md)); whether the band plays a song is expressed by adding it to an event setlist. The decision itself (every song enters the Songbook) is unchanged.

## Context and Problem Statement

`idea.md` §12 left open whether every added song enters the shared Songbook (A) or only songs approved by the band (B).

## Decision Drivers

* Transparency and easy discovery for five people
* No extra approval step or admin bottleneck (FR-01: collaborative)
* Single source of truth that duplicates can be checked against

## Considered Options

* A — all songs enter the Songbook; suggesting is a separate act
* B — only approved songs enter the Songbook

## Decision Outcome

Chosen: **A.** Adding a song makes it visible to everyone with status `New`. Whether the band wants to play it is a *Suggestion* concern, kept separate ([ADR-0006](0006-song-suggestion-performance-separation.md)). Songs can be archived by an admin to reduce clutter.

### Consequences

* Good: one catalogue, reliable duplicate detection, simple mental model.
* Bad: the catalogue can grow with songs nobody will play; mitigated by status filters, default sort by recency, and the archive.

### Confirmation

Spec FR-03 and the Songbook default view (non-archived, all statuses).

## More Information

Recommendation in `idea.md` was also A. Revisit only if clutter becomes a real complaint (then add a "hide New" default filter before considering approval workflows).
