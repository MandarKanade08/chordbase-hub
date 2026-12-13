---
status: accepted
date: 2026-12-09
decision-makers: project owner
---

# Feature-module architecture

## Context and Problem Statement

Goal G-4: adding a new feature must not be a big task, and AI-assisted contributors must not scatter logic across the app. Where does code for a feature live, and what may depend on what?

## Decision Drivers

* A change should touch one folder
* Business rules independent of the UI framework (testable without a browser)
* Cross-cutting concerns (auth, activity log, errors) applied uniformly

## Considered Options

* Feature folders (`src/features/<name>/`) with a fixed internal shape
* Layer folders (`components/`, `services/`, `models/` at top level)
* Domain-driven design with full hexagonal ports/adapters

## Decision Outcome

Chosen: **feature folders with a fixed shape**: `schema.ts`, `validation.ts`, `service.ts`, `queries.ts`, `actions.ts`, `components/`, `*.test.ts`, `index.ts` (public API). Routes in `src/app` stay thin.

Rules:
1. Dependency direction: `app → actions → service → db`. Services are framework-free.
2. A feature talks to another feature only via its `index.ts`.
3. Every mutation goes through a service that authorises, runs one transaction, and records an `activity_events` row (via `lib/activity`), so new features inherit the activity feed (FR-13).
4. New operations are registered in `src/lib/operations.ts` (authz matrix).
5. Shared helpers go to `src/lib/*`; `lib` never imports `features`.

### Consequences

* Good: the [add-a-feature recipe](../guides/adding-a-feature.md) is mechanical; tests live beside code; easy for agents to follow.
* Bad: some boilerplate per feature; accepted for consistency.
* Bad: rules need enforcement, otherwise they erode.

### Confirmation

ESLint `no-restricted-imports` rules (service must not import `next/*`; features must not import other features' internals); M7 proves the recipe by adding a sample feature in minutes.
