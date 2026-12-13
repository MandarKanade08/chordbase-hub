---
status: accepted
date: 2026-12-09
decision-makers: project owner
---

# Testing strategy: Vitest + PGlite + Playwright

## Context and Problem Statement

The app is built locally and must be "unit tested properly" before the owner uploads it. Tests must run offline with no external accounts (NFR-15) and verify database constraints, authorisation and the end-to-end workflow.

## Decision Drivers

* Real SQL behaviour (constraints, transactions) in tests
* Fast feedback; deterministic (no wall-clock, no network)
* Cover the highest risks: authorisation, data integrity, derived stats

## Considered Options

* Vitest + PGlite (real Postgres semantics in-process) + Playwright e2e
* Jest + mocked repositories
* Docker Postgres for all tests

## Decision Outcome

Chosen: **Vitest for unit/service tests with PGlite running the real migrations; Testing Library for a few interactive components; Playwright for the Definition-of-Done scenario and mobile/a11y checks.** Details and gates in [06-test-strategy](../spec/06-test-strategy.md): ≥ 90 % coverage on services, mandatory authorisation matrix test, injected clock.

### Consequences

* Good: constraints are really tested; no Docker needed to run the suite.
* Bad: PGlite is not identical to Neon; mitigated by a pre-release smoke run against Docker Postgres and by sticking to standard SQL.
* Bad: Playwright needs browser binaries (downloaded once at setup; a documented prerequisite).

### Confirmation

`npm run verify` is the gate for every milestone.
