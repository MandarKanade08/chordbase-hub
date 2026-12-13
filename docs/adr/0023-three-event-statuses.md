---
status: accepted
date: 2026-12-13
decision-makers: project owner
---

# Three event statuses: Upcoming, Done, Cancelled

## Context and Problem Statement

An event had four statuses: Planning, Confirmed, Completed and Cancelled. Nothing in the app behaved differently for Planning and Confirmed: both counted as upcoming, both allowed voting and setlist changes. A usability review (2026-12-13) found the event page asks a small office band for more ceremony than a lunch-break session needs, and the owner chose to reduce the statuses to three. The app is not deployed yet, so there is no production data to keep.

## Decision Drivers

* Show only information that stays true without anyone maintaining it
* Keep the interface quiet (spec 03, visual language)
* No production data exists, so the stored values may change

## Considered Options

* Remove `confirmed` from the data model and show three statuses
* Keep four stored statuses and show Planning and Confirmed under one name
* Keep four statuses

## Decision Outcome

Chosen option: "Remove `confirmed` from the data model", because a stored value that no rule reads and no screen shows is dead data every later change has to carry.

* `event_status` is `planning | completed | cancelled` (migration `0008`). An event stored as `confirmed` becomes `planning`.
* The screens name them **Upcoming**, **Done** and **Cancelled**. The stored names are unchanged, so rules written against `planning` and `completed` read as before.
* Rules that said "`planning` or `confirmed`" (voting BR-04.3, upcoming BR-06.2, adding songs BR-07.5, Home) now say `planning`. [ADR-0016](0016-event-scoped-informational-votes.md) is read the same way.
* Event type, venue and description are unchanged.

### Consequences

* Good: one fewer choice on the event page; "upcoming" has one meaning in code and on screen.
* Bad: a band can no longer mark a date as agreed. The event name or description can say so.
* Bad: a backup file exported before this change that contains a `confirmed` event is refused on restore; change the value to `planning` in the file first.
