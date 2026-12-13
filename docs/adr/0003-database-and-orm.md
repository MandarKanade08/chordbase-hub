---
status: accepted
date: 2026-12-09
decision-makers: project owner
---

# PostgreSQL with Drizzle ORM (Neon in production, PGlite in tests)

## Context and Problem Statement

The data is relational (songs, events, setlist items, votes) and integrity matters (unique votes, ordered setlists, history). Need a free production database that does not get paused for inactivity, and tests that run offline with real SQL (NFR-15).

## Decision Drivers

* Real constraints (unique, partial unique, deferrable, check, composite FK)
* Free tier that wakes automatically
* Offline, account-free tests
* Type-safe queries; SQL stays visible

## Considered Options

* PostgreSQL via Neon Free + Drizzle ORM; PGlite for tests/dev
* Supabase (Postgres + auth + realtime)
* SQLite/Turso
* Prisma ORM

## Decision Outcome

Chosen: **PostgreSQL, Drizzle ORM + drizzle-kit migrations; Neon Free in production; PGlite in unit/integration tests and optional local dev (Docker Postgres also supported via `DATABASE_URL`)**.

Search is `ILIKE` on normalised columns, which is sufficient at ≤ 2,000 songs; `pg_trgm` is the upgrade path.

### Consequences

* Good: strong integrity, standard SQL, portable to any Postgres host; Neon scales compute to zero and resumes on connection (brief cold start) instead of pausing the project.
* Good: tests use the *same* migrations on PGlite, so constraints are really tested.
* Bad: PGlite/Neon behaviour can differ in edge cases (extensions, driver); mitigated by keeping SQL standard and running a smoke test against a real Postgres (Docker) before releases.
* Bad: free-tier limits (storage cap, compute hours) are provider policy and may change; data is small and export exists (FR-12).

### Confirmation

Migration test applies all migrations to a fresh PGlite; constraint tests assert the DB rejects invalid states.

## Pros and Cons of the Options

### Supabase
* Good: integrated auth/DB. Bad: free projects can be paused after a week of inactivity and default auth email is restricted without custom SMTP — poor fit for a band that may not use the app for a week.

### SQLite/Turso
* Good: simple. Bad: weaker constraint features (deferrable unique, partial index semantics differ), another provider; Postgres is more standard.

### Prisma
* Good: mature. Bad: heavier runtime/engine and migrations that hide SQL; Drizzle is lighter and edge/serverless friendly.

## More Information

Re-verify Neon Free limits at deployment time (documentation currently lists 1 GB storage and monthly compute-hour allowance per project).

### Implementation note (M0)

The production client is the standard `pg` driver (node-postgres) through Drizzle, using Neon’s pooled connection string, rather than Neon’s vendor-specific serverless driver. This keeps the code portable to any PostgreSQL host and supports interactive transactions. PGlite is loaded only when `DATABASE_URL` is unset, and production mode refuses to start without `DATABASE_URL` unless `ALLOW_EMBEDDED_DB=true` is set for a local end-to-end run.
