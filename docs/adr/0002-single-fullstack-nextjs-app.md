---
status: accepted
date: 2026-12-09
decision-makers: project owner
---

# Single full-stack Next.js (TypeScript) application

## Context and Problem Statement

A five-person band app with very low traffic must be free to host and trivial to operate (G-2), usable on mobile (G-1), and easy to extend (G-4). Do we split frontend and backend?

## Decision Drivers

* One deployable, no always-on server, free hosting
* One language end to end (shared validation types)
* Strong ecosystem for AI-assisted development
* Easy mobile-friendly UI and later PWA

## Considered Options

* Single Next.js app (App Router, Server Components, Server Actions)
* SPA (Vite/React) + separate API (Node/Java)
* Server-rendered non-JS framework (Rails/Django/Laravel)

## Decision Outcome

Chosen: **single Next.js + TypeScript (strict) app**. Server Components for reads, Server Actions for writes ([ADR-0015](0015-server-actions-and-service-layer.md)), route handlers only for auth/health/export.

### Consequences

* Good: one repo, one deploy, free on Vercel Hobby, type-safe from DB to UI.
* Bad: tied to the Next.js release cadence; Server Actions are an RPC style rather than a documented REST API.
* Mitigation: business logic lives in framework-free services ([ADR-0007](0007-feature-module-architecture.md)), so a REST layer or another framework could reuse it; platform-specific code is isolated in `src/lib/platform/`.

### Confirmation

Lint rule: `src/features/**/service.ts` must not import from `next/*`.

## Pros and Cons of the Options

### SPA + separate API
* Good: explicit API contract. Bad: two deployables, CORS/auth complexity, more to maintain for 5 users.

### Rails/Django/Laravel
* Good: batteries included. Bad: free hosting for always-on servers is weaker/more fragile; owner and tooling are TypeScript-oriented.

## More Information

Revisit if a native mobile app or third-party API consumers appear (then add a documented REST layer over the same services).
