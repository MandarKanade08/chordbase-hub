---
status: accepted
date: 2026-12-09
decision-makers: project owner
---

# Server Actions over a service layer; no public REST API

## Context and Problem Statement

The app needs a way for the UI to mutate data securely. Options range from a public REST/GraphQL API to RPC-style Server Actions. The only client is our own web UI.

## Decision Drivers

* Fewer moving parts; no API versioning for a single client
* Business logic testable without HTTP or a browser
* Uniform validation and error handling
* Keep the option to expose an API later

## Considered Options

* Server Actions (thin) calling framework-free services; Zod at the boundary
* REST route handlers for everything
* tRPC

## Decision Outcome

Chosen: **Server Actions that only parse (Zod), authenticate (guard) and delegate to services.** Services contain all rules and are what tests call. Results use `ActionResult<T>` with typed error codes ([05-api-contracts](../spec/05-api-contracts.md)). Route handlers are used only for auth endpoints, health and file exports.

### Consequences

* Good: minimal boilerplate; end-to-end types; every operation has one place for rules and tests.
* Bad: no ready-made external API; Server Actions are POST-only RPC and are not a stable public contract.
* Mitigation: because services are framework-free and registered in `operations.ts`, a REST layer can be generated over them later without touching rules.

### Confirmation

Lint rule: actions may only import services, validation, `lib/*`; the registry test ensures every action maps to a registered operation.
