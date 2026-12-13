---
status: accepted
date: 2026-12-09
decision-makers: project owner
---

# Archive instead of delete

## Context and Problem Statement

Songs, events and performances form the band's memory. Hard deletion would break history (e.g. a song's play history) and is irreversible for a hobby band without backups.

## Decision Drivers

* Preserve history and references
* Reversibility of mistakes
* Simple UI

## Considered Options

* `archived_at` timestamp (songs, events) and explicit status values (cancelled, skipped); no hard delete of history
* Soft-delete flag on every table
* Hard delete with cascades

## Decision Outcome

Chosen: **archive timestamps, only for songs and events (admin-only), plus domain statuses.** Setlist items that were never performed can be removed; performed/skipped items cannot (set to skipped). Votes and comments by their author may be deleted because they carry no history value. Restoring uses `archived_at = null`, preserving the song's previous status.

### Consequences

* Good: reversible, history-safe, simple queries (`archived_at is null` in default lists, centralised in query helpers).
* Bad: data never shrinks; negligible at this scale.

### Confirmation

Service tests for archive/restore and for rejecting removal of played items; admin export includes archived records.
