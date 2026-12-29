# 06 — Test Strategy and Acceptance

Status: Draft v0.3. The suite must pass offline on a clean machine with no accounts and **no network** (NFR-15).

## Tooling

| Layer | Tool | Purpose |
|---|---|---|
| Unit + service/integration | **Vitest** | Fast TypeScript tests |
| Database in tests | **PGlite** (in-process Postgres/WASM) + the real Drizzle migrations | Real SQL, constraints, transactions; no Docker, no network |
| External provider in tests | **Fake `SongMetadataProvider`** + recorded MusicBrainz JSON fixtures; the HTTP adapter is tested with an injected `fetch` and clock | No real network call in any test; failure, timeout and 429 are injected |
| Component | **Testing Library** (jsdom) | Critical interactive components only (vote strip, add-song search groups, setlist editor, key picker) |
| End-to-end | **Playwright** against `next start` with `ALLOW_EMBEDDED_DB=true` (PGlite) or a local Postgres | The Definition-of-Done scenario, mobile viewport, axe accessibility |
| Lint/type | ESLint, TypeScript strict, Prettier | `npm run verify` |

`npm run verify` = lint + typecheck + unit/integration + build. `npm run test:e2e` runs Playwright separately.

## Test pyramid and what must exist

| Level | Scope | Examples (non-exhaustive) |
|---|---|---|
| **Pure unit** | No I/O | `normalizeForMatch` table (accents, `Perfect (Live)`, Devanagari preserved), key regex/display, longest-gap, login ID rules, chord-search and chord-link parsing, reorder helper, CSV escaping, invite token hashing, URL validators; song length reading and totals; chord sheets (line kinds, ChordPro, pairing chords with words for wrapping, transposing, the spellings of chord names, the notes and shapes of every kind of chord, the scroll's speed incl. fitted to a song); the calendar file (escaping, folding at 75 bytes without cutting a character); the reasons an online search can fail; reading lists for the bulk upload (delimiters, quotes, encodings, spreadsheet habits), look-alikes, and the state of its review screen |
| **Service + DB** | Service functions with PGlite per test file (fresh schema, truncate between tests) | Every AC in [01](01-functional-requirements.md); duplicate guard; vote upsert/clear and own-vote-only; vote rejected for completed event / played item; votes change nothing else; votes cascade-deleted with item; played/skip/correct flows; derived stats; band isolation; last-admin rule; invite limit/expiry/single-use; song+item created atomically from a candidate |
| **Constraints** | Raw SQL against migrated schema | Unique vote per (item, member); metadata-cache PK; deferrable position unique; check constraints; composite FK blocks cross-band refs; vote cascade on item delete |
| **Metadata provider** | `searchSongMetadata` service + MusicBrainz adapter | Candidate mapping and collapsing from fixtures; 8-result cap; "In Songbook" flag; 7-day cache hit/miss/expiry; 1 req/s spacing and 10/min per-member limit (injected clock); 3 s timeout; 429/503/network error → `unavailable`; circuit breaker open/close; `none` provider; User-Agent format and no member data in the request (AC-14.1…14.6) |
| **Authorisation matrix** | Every command × {anonymous, deactivated, member, admin, other-band member} | `authz.matrix.test.ts` reads the operation registry (`src/lib/operations.ts`); a command not in the matrix fails the test. *(M1: implemented for {anonymous, member, admin} with side-effect snapshots on denial; deactivated and other-band callers are covered by service tests: AC-01.4, AC-02.x.)* |
| **Migration** | Apply all migrations to empty DB; apply to seeded DB | No drift: `drizzle-kit check`; schema in code equals migrated schema. A migration that touches a table in use is run on a database that already holds rows written the way the release before it wrote them (`src/db/migrations.test.ts`: `0005`, `0010`), and the old way of writing is tried again afterwards |
| **Component** | Interaction | Vote chips toggle; setlist up/down buttons produce correct `orderedItemIds`; key picker validation |
| **E2E** | Full stack with the fake provider | DoD scenario (below); mobile viewport; no horizontal scroll; no third-party requests from the browser; add-song still works when the provider is down |

## Coverage and quality gates

- Domain/service layer: **≥ 90 %** line and branch coverage (Vitest coverage, enforced in `verify`).
- Every FR acceptance criterion maps to at least one test id in the traceability table (`docs/spec/07-roadmap-and-traceability.md`); a PR that adds an AC adds its test.
- Bugs get a failing regression test first.
- No test depends on wall-clock "now": services take a `clock` dependency; tests fix dates (e.g. 2026-12-09).

## Definition-of-Done e2e script

Mirrors [00 §7](00-overview-and-scope.md#7-definition-of-done-acceptance-scenario): setup → invites (4) → Arjun adds 3 songs (2 from fixture search results, 1 manual; one result already in the Songbook is reused, asserting a single song row) → Neha creates the event and adds songs via the unified search; Zoya adds an existing song → 5 members vote, one changes, asserting votes changed nothing else → Maya reorders and sets keys → Dev, on a 390 × 844 viewport, sees the setlist with chord links and asserts their `href`s → any member records played with a different actual key → Songbook shows last played/key/count → a second event reuses a song and the first event's history is unchanged. A second run repeats step 1–3 with the provider forced to fail and asserts manual add works.

## Test data

`src/test/factories.ts` builds bands, members and songs deterministically. `npm run db:seed` (dev only) loads a realistic demo band (5 members, ~40 songs, 3 events) used by manual testing and screenshots in the usage guide.

## Manual checks per release

Keyboard-only pass of setlist reorder and vote buttons; screen reader labels on vote chips; iOS Safari + Android Chrome smoke; cold-start behaviour (loading skeleton) after DB idle; **one manual live MusicBrainz search per release** (the only check that touches the real service; confirms the User-Agent is accepted and the response shape still matches the fixtures); export opens in a spreadsheet without formula execution.
