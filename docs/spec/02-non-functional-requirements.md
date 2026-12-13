# 02 — Non-Functional Requirements

Status: Draft v0.3. Each requirement is measurable where possible and says how it is verified.

| ID | Area | Requirement | Verification |
|---|---|---|---|
| NFR-01 | **Cost** | Production runs on free tiers only (Vercel Hobby, Neon Free). No paid service, domain or SMTP is required. | Deployment guide lists only free services ([ADR-0010](../adr/0010-free-tier-hosting.md)) |
| NFR-02 | **Capacity** | Designed for 1 band, ≤ 8 members, ≤ 2,000 songs, ≤ 500 events, ≤ 20,000 setlist items. Database stays well under the 1 GB free cap (estimated < 50 MB at that size). | Seed/perf test with the capacity numbers |
| NFR-03 | **Performance** | Server response (p95) < 500 ms for pages once the DB is warm; list pages paginate (page size 50) and use single aggregate queries (no N+1). Neon cold start (≈ first request after 5 min idle) shows a loading skeleton and completes < 5 s. | Query-count assertions in tests; manual check |
| NFR-04 | **Mobile-first** | Every screen is usable at 360 × 640 with no horizontal scroll; tap targets ≥ 44 px; primary navigation is a bottom bar on mobile. | Playwright at mobile viewport; manual |
| NFR-05 | **Accessibility** | WCAG 2.1 AA targets: contrast, focus visibility, labels, keyboard operation of all actions including **reorder** (up/down buttons, not drag-only). | Automated axe check in e2e; manual keyboard pass |
| NFR-06 | **Authentication** | Login ID or email + password (BR-01.8), salted slow hash (library default: scrypt/argon2), HTTP-only secure same-site cookies, session rotation on sign-in, throttled attempts. | Auth tests, review of config |
| NFR-07 | **Authorisation** | Every server operation verifies authenticated user → active membership → role → record's `band_id`. No operation accepts `band_id` from the client. | Authorisation matrix test covers every operation ([06](06-test-strategy.md)) |
| NFR-08 | **Input safety** | Zod validation on every input; parameterised queries only (ORM); output escaped; links `rel="noopener noreferrer"`; only `http(s)` URLs stored; CSRF protection via framework defaults (Server Actions origin check / SameSite cookies). | Unit tests for validators; code review checklist |
| NFR-09 | **Secrets** | Secrets only in environment variables; `.env*` git-ignored; `.env.example` has placeholders; no secret reaches client bundles (only `NEXT_PUBLIC_*` is public). | Lint rule + build check; deployment guide |
| NFR-10 | **Data integrity** | DB constraints enforce: one vote per (setlist item, member); contiguous unique setlist positions per event; enum values; FK integrity incl. composite `(band_id, id)` FKs; unique `(provider, query_key)` in the metadata cache. | Constraint tests with PGlite |
| NFR-11 | **Reliability / backup** | Admin can export all band data at any time (FR-12). Neon point-in-time restore is a bonus, not relied on. Migrations are forward-only, versioned, and tested on an empty and a seeded DB. | Export test; migration test |
| NFR-12 | **Availability** | No always-on component to maintain; no cron/keep-alive needed. Acceptable downtime = provider outages. | Architecture review |
| NFR-13 | **Privacy** | No analytics, ads, trackers or third-party scripts/fonts loaded at runtime (fonts self-hosted/system). The **only** outbound call is the server-side MusicBrainz search, which sends the query text only (no member, band or session data) with an identifying `User-Agent`; it can be disabled (`MUSIC_SEARCH_PROVIDER=none`). Data is only visible to band members. | Network inspection in e2e (no third-party requests from the browser); provider request test (AC-14.6) |
| NFR-14 | **Maintainability** | TypeScript strict; ESLint + Prettier; feature modules with enforced dependency direction; every public service function has a unit/integration test; ADR for each hard-to-reverse decision. | CI-equivalent local script `npm run verify` |
| NFR-15 | **Testability** | The whole test suite runs offline with no external accounts: in-process PGlite for the DB and a fake/fixture-based metadata provider (no network). | `npm test` on a clean machine with the network disabled |
| NFR-16 | **Extensibility** | New feature = new folder under `src/features/<name>` + route + (optional) migration + tests, following the recipe in [adding-a-feature](../guides/adding-a-feature.md). Auth and metadata/AI sit behind interfaces. | Recipe validated by implementing a sample feature during M7 |
| NFR-17 | **Observability** | Structured server logs (no PII, no passwords/tokens), `/api/health` endpoint (DB reachable). Vercel's free logs suffice. | Test for log redaction; health test |
| NFR-18 | **Browser support** | Last 2 versions of Chrome, Safari (iOS 16+), Firefox, Edge. | Manual smoke |
| NFR-19 | **Localisation** | English UI; dates in the band's time zone; text stored as UTF-8 (Hindi/Marathi song titles must work, search accent-insensitive). | Unicode test cases |
| NFR-20 | **Licensing/commercial** | Vercel Hobby is non-commercial. The band app is personal/hobby use; this is documented. Moving to commercial use requires moving hosts (portable by design, [ADR-0010](../adr/0010-free-tier-hosting.md)). | Documented |
| NFR-21 | **External dependency resilience** | MusicBrainz outage, slowness (> 3 s), 429/503 or being disabled never blocks any workflow; manual add always works. Outbound rate ≤ 1 request/second per instance; repeated queries served from a 7-day DB cache; 60 s circuit breaker after failures. | Provider tests with injected failures and clock (AC-14.2/14.3/14.4) |

## Portability promise

The app is a standard Next.js app on standard Postgres. It can be self-hosted (Docker) or moved to another host/DB by changing environment variables only. No proprietary runtime APIs are used outside `src/lib/platform/` (the only place allowed to import Vercel- or Neon-specific packages).
