# Technical Design

Status: Draft v0.3 (design before code). Decisions are justified in [`docs/adr/`](../adr/README.md); this document is the map.

## 1. Context

```mermaid
flowchart LR
  Member[Band member<br/>phone / desktop] -->|HTTPS| App[ChordBase Hub<br/>Next.js on Vercel Hobby]
  App -->|SQL over HTTPS/WebSocket| DB[(Neon Postgres Free)]
  App -->|server-side search, cached, optional| MB[MusicBrainz API]
  App -.->|P3, optional| AI[AI provider]
```
Single deployable, single database, no queues, no cron, no email provider. The one outbound dependency is the optional, cached, fail-soft MusicBrainz search ([ADR-0017](../adr/0017-musicbrainz-search-in-mvp.md)).

## 2. Stack

| Concern | Choice | ADR |
|---|---|---|
| Language / framework | TypeScript (strict), Next.js App Router, React | [0002](../adr/0002-single-fullstack-nextjs-app.md) |
| UI | Tailwind CSS + shadcn/ui, system fonts | [0013](../adr/0013-mobile-first-ui.md) |
| Database / ORM | PostgreSQL (Neon prod, PGlite tests), Drizzle ORM + drizzle-kit | [0003](../adr/0003-database-and-orm.md) |
| Auth | Better Auth, email+password, DB-backed sessions, admin-issued links | [0004](../adr/0004-authentication.md) |
| Authorisation | Server-side guard + service layer; two roles | [0005](../adr/0005-authorization-model.md) |
| Validation | Zod (shared by actions and forms) | [0015](../adr/0015-server-actions-and-service-layer.md) |
| Forms | React Hook Form + Zod resolver (only where forms are non-trivial) | — |
| Drag & drop | `@dnd-kit` plus mandatory up/down buttons | [0014](../adr/0014-setlist-ordering.md) |
| Tests | Vitest, PGlite, Testing Library, Playwright | [0011](../adr/0011-testing-strategy.md) |
| Song search | `SongMetadataProvider` interface; MusicBrainz adapter (server-side, cached, rate-limited) | [0009](../adr/0009-metadata-provider-interface.md), [0017](../adr/0017-musicbrainz-search-in-mvp.md) |
| Votes | Informational, attached to setlist items | [0016](../adr/0016-event-scoped-informational-votes.md) |
| Hosting | Vercel Hobby + Neon Free | [0010](../adr/0010-free-tier-hosting.md) |

Exact versions are pinned in `package.json` at M0; ADRs are re-verified against current docs then (library landscapes move — e.g. Auth.js now being stewarded by the Better Auth team was the reason for ADR-0004).

## 3. Code structure

```
src/
├── app/                      # Next.js routes only: thin pages, layouts, route handlers
│   ├── (public)/             # login, setup, join, reset
│   ├── (app)/                # authenticated shell: home, songs, events, members, settings
│   ├── api/                  # health, export, an event's calendar file (no auth HTTP surface: ADR-0004)
│   └── manifest.ts           # web app manifest; the icons are files in /public (ADR-0026)
├── features/                 # ONE FOLDER PER FEATURE  (the unit of change)
│   ├── songs/
│   │   ├── schema.ts         # Drizzle tables for this feature (re-exported by src/db/schema)
│   │   ├── validation.ts     # Zod schemas (input contracts)
│   │   ├── service.ts        # business rules; takes ctx; writes activity; transactional
│   │   ├── queries.ts        # read models (derived stats, lists)
│   │   ├── actions.ts        # Server Actions: parse → guard → service → ActionResult
│   │   ├── components/       # feature UI
│   │   └── *.test.ts
│   ├── events/  setlists/ (incl. votes)  performances/  members/  home/  settings/  activity/
├── lib/
│   ├── auth/                 # Better Auth config, accounts.ts (credential writes), tokens, paths — only place touching auth tables
│   ├── authz.ts              # Actor + authorize(role): the pure rule every service calls first
│   ├── rate-limit/           # DB-backed fixed-window counters (sign-in, link redemption)
│   ├── db/                   # client factory (standard pg driver in prod, embedded PGlite in dev/test), health, types
│   ├── text/ music/          # pure helpers: normalize, key, chord sheets, song length
│   ├── calendar/             # an event as an iCalendar file (pure)
│   ├── result.ts             # ActionResult, error codes, helpers
│   ├── clock.ts              # injectable time
│   ├── operations.ts         # registry of all commands (drives the authz matrix test)
│   ├── integrations/         # music-search (MusicBrainz, MVP) + AI (P3) provider interfaces
│   └── platform/             # ONLY place allowed to import Vercel/Neon-specific packages
├── components/ui/            # shadcn primitives; components/layout/ shell, nav
├── config/app.ts             # product name, limits, constants
└── test/                     # factories, PGlite harness
drizzle/                      # generated + annotated SQL migrations
docs/                         # spec, adr, architecture, guides
```

**Dependency direction (enforced by lint rule `no-restricted-imports`):**
`app → features/*/actions → features/*/service → db`. Features may import `lib/*`; **features must not import other features' internals** — they use the other feature's `index.ts` public API. `lib/*` imports nothing from `features/*`.

## 4. Request lifecycle (write)

1. UI calls a Server Action (`features/<f>/actions.ts`).
2. Action: Zod-parse input → `requireMember()`/`requireAdmin()` → returns `ctx`.
3. Service: re-check object-level rules (record's `band_id === ctx.bandId`, role), apply business rules, run **one DB transaction**: mutation + `activity_events` row.
4. Action returns `ActionResult`; calls `revalidatePath/Tag` for affected pages.
5. Errors: expected → typed result; unexpected → logged without PII, generic `INTERNAL`.

Reads: Server Component → `queries.ts` function with `ctx` → plain serialisable data.

## 5. Security design

- Auth cookie: HTTP-only, Secure, SameSite=Lax; session stored in DB so deactivation takes effect immediately (guard re-reads membership every request).
- **Band id never from the client.** Composite FKs add a DB-level safety net.
- `/setup` only when zero users (+ optional `SETUP_TOKEN`); invites/reset links are random 256-bit tokens, hash stored, single-use, expiring.
- Rate limiting for sign-in, link redemption, online search and bulk upload via a small DB-backed counter (no Redis; [ADR-0004](../adr/0004-authentication.md)).
- **Outbound call hygiene (MusicBrainz):** server-side only; query text only; identifying `User-Agent` from env; 3 s timeout; 7-day DB cache; 1 req/s spacing; circuit breaker; response parsed with Zod and treated as untrusted data (rendered escaped, never as HTML).
- Security headers via `next.config` (CSP without third-party origins, `X-Content-Type-Options`, `Referrer-Policy`, frame-ancestors none).
- **Uploaded lists** (FR-20) are untrusted text: split into strings by our own linear-time reader, size-limited before reading, validated per song on the server with the rules of the add-song form, shown escaped, rate-limited per member. What the browser says about a song's status is never used.
- Exports sanitise CSV cells; never include credentials/tokens.
- Dependency hygiene: `npm audit` in `verify` (report-only), lockfile committed.
- Threat model summary: untrusted = every client input and every pasted URL; trusted = server code + DB. Highest-value risks: cross-band access (mitigated by guard + FKs + matrix test), account takeover via leaked links (single-use, short expiry, admin-mediated), stored XSS via notes/comments (React escaping, no `dangerouslySetInnerHTML`, `http(s)` URL allow-list).

## 6. Performance design

- Lists use aggregate SQL (see data model) with indexes; paginated.
- Server Components fetch data on the server; client JS limited to interactive islands (vote strip, add-song search, setlist editor).
- Neon cold start: Suspense + skeletons; no keep-alive pinging (would burn free compute hours; [ADR-0010](../adr/0010-free-tier-hosting.md)). The app uses the standard `pg` driver over Neon's pooled connection string (not a vendor driver), so it stays portable to any Postgres and supports interactive transactions (reorder, atomic song+item creation).

## 7. Extensibility points

| Future need | Where it plugs in |
|---|---|
| New entity/feature | New `features/<name>` folder, [recipe](../guides/adding-a-feature.md) |
| Another metadata source / AI | Implement `SongMetadataProvider` in `lib/integrations/music-search` or `lib/integrations/ai` and select by config ([ADR-0009](../adr/0009-metadata-provider-interface.md), [ADR-0017](../adr/0017-musicbrainz-search-in-mvp.md)) |
| AI | `lib/integrations/ai` implements `AiProvider`; results are proposals only |
| Google sign-in | Better Auth social provider config in `lib/auth` only |
| Multiple bands | Data already band-scoped; add band switcher + remove "one band per user" unique |
| Different host/DB | Env vars + `lib/platform` adapter; see [deployment guide](../guides/deployment.md#moving-elsewhere) |
