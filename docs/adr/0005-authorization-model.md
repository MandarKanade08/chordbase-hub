---
status: accepted
date: 2026-12-09
decision-makers: project owner
---

# Server-side guard, two roles, band scoping

## Context and Problem Statement

All members collaborate equally on music; only member management, settings and archive/restore are restricted (FR-01/02/12). The app must prevent any cross-band or unauthenticated access even though only one band exists today.

## Decision Drivers

* Simplicity (no RBAC engine)
* Security by construction: impossible to forget the check
* Future multi-band support

## Considered Options

* Two roles (`admin`, `member`) + central guard + band-scoped rows
* Full RBAC/permissions table
* Database row-level security (RLS)

## Decision Outcome

Chosen: **two roles, a central guard, band scoping everywhere.**

1. `requireMember()` / `requireAdmin()` in `src/lib/auth/guard.ts` resolve session → active membership → `ctx { userId, bandId, role }` on every action/query. Membership is re-read each request.
2. `bandId` comes only from `ctx`. Every query filters by `band_id`; services re-check object ownership.
3. Defence in depth: composite foreign keys `(band_id, id)` prevent cross-band references.
4. Every command is registered in `src/lib/operations.ts` with its required role; `authz.matrix.test.ts` fails if a command is unregistered.

### Consequences

* Good: small, testable, hard to bypass; scales to multiple bands by adding a band switcher.
* Bad: no per-resource permissions; acceptable for a collaborative band.
* Neutral: RLS is not used because the Neon connection is a single application role; revisit if direct DB access by users appears.

### Confirmation

Authorisation matrix test (anonymous, deactivated, member, admin, other-band member × every command).
