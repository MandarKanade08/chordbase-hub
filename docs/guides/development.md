# Development Guide

> **Status (2026-12-13):** accurate for the first release: milestones M0 to M6 plus login IDs, profiles, the starter songbook and chord sheets (migrations up to `0007`). End-to-end browser tests (Playwright, milestone M7) are not built yet.

## Principles for this repository

- **Local only until published.** No remote, no pushes, no deploys, no third-party accounts are needed or used to develop and test. The repository is not a git repository until the owner publishes it ([publishing guide](publishing.md)). From then on GitHub runs the same gates on every pull request and deploys `main` ([Continuous integration](#continuous-integration-after-publishing)).
- Docs are built in parallel with code: see the [documentation policy](../spec/00-overview-and-scope.md#6-documentation-policy).

## Prerequisites

- **Node.js 22**, version 22.13 or newer (see `.nvmrc` and `engines` in `package.json`: Node 23 and later are not supported yet) and npm.
- **Windows, macOS or Linux.** The command blocks in the guides are written for PowerShell. Where a command is different in the Mac or Linux terminal, that form follows it, marked *Mac*; `npm`, `npx`, `node` and `git` commands are the same everywhere. On a Mac, install Node 22 from <https://nodejs.org> or with nvm (`nvm install` in the project folder reads `.nvmrc`). The Mac forms were written on 2026-12-13 and have not been run on a Mac yet.
- No database install: dev and tests use **PGlite** (Postgres compiled to WASM, in-process). Docker is optional and only for a pre-release smoke test against real Postgres.
- Tests never touch the network: the MusicBrainz provider is replaced by a fake and recorded fixtures.
- Next.js collects anonymous telemetry by default. This project's policy is **no telemetry**; run once per machine:

```powershell
npx next telemetry disable
```

## Setup

```powershell
npm ci
copy .env.example .env.local   # all values are optional in development
npm run db:migrate             # creates ./.data/pglite (git-ignored) and applies migrations
npm run dev                    # http://localhost:3000
```

*Mac:* the second line is `cp .env.example .env.local`.

Moving to another machine: `.data` (the local database) and `.env.local` are not part of the repository and stay behind. Run the four lines above on the new machine and create the band again at `/setup`. To carry the data over instead, export it on the old machine first (**Settings → Export → Everything (JSON)**), and on the new one load the file with `npm run db:restore` after `npm run db:migrate` and **before** opening `/setup` (the script needs an empty database; the restore steps in the [deployment guide](deployment.md) apply, with `DATABASE_URL` left unset).

On first run open http://localhost:3000/setup to create the band and the admin account (the app redirects to `/login` otherwise). Delete `./.data/pglite` to start over.

With `DATABASE_URL` empty the app uses the embedded PGlite database in `./.data/pglite`. Set `DATABASE_URL` to use any PostgreSQL instead (the same migrations run on both).

**Running the production build locally** (`npm run build && npm start`) sets `NODE_ENV=production`, which requires `DATABASE_URL`, `APP_URL`, `BETTER_AUTH_SECRET` and, for `/setup`, a `SETUP_TOKEN`: the rules of a hosted deployment. For local end-to-end runs only, opt in to the embedded database with `ALLOW_EMBEDDED_DB=true` (never set this on a real deployment; it also lifts the `APP_URL` and `SETUP_TOKEN` requirements, and `BETTER_AUTH_SECRET` is still needed):

```powershell
$env:ALLOW_EMBEDDED_DB = "true"; npm start
```

*Mac:*

```bash
ALLOW_EMBEDDED_DB=true npm start
```

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Dev server (Turbopack) |
| `npm run build` / `npm start` | Production build / run |
| `npm test` | Vitest unit, service and constraint tests (PGlite, offline) |
| `npm run test:coverage` | Same, with the 90 % coverage gate on `src/lib`, `src/config` and feature services |
| `npm run lint` / `npm run typecheck` | ESLint (incl. architecture import rules) / TypeScript strict |
| `npm run format` / `npm run format:check` | Prettier (code and config; Markdown is not auto-formatted) |
| `npm run docs:check` | Verifies relative links and anchors in all Markdown files |
| `npm run db:generate` | Generate a migration from schema changes (`drizzle-kit`); review and annotate the SQL |
| `npm run db:migrate` | Apply `./drizzle` migrations to `DATABASE_URL` (or the embedded dev DB) |
| `npm run deps:check` | Offline lockfile policy gate (registry source, integrity, install scripts, licences, deprecations; [ADR-0018](../adr/0018-dependency-supply-chain-policy.md)) |
| `npm run audit` | `npm audit` for production dependencies (needs network). Fails on a high or critical advisory; CI runs it on every pull request |
| `npm run verify` | lint + typecheck + format check + tests with coverage gate + build + docs check + deps check |
| `npm run db:restore -- export.json` | Load an export into an empty, migrated database (needs `RESTORE_ADMIN_PASSWORD`; [deployment guide](deployment.md#backup-and-restore)) |
| `npm run icons` | Draws the app's four icons into `public/` (`scripts/make-icons.ts`, [ADR-0026](../adr/0026-installable-web-app.md)). The files are committed; run this only after changing the drawing or the sizes |
| `npm run db:seed:songs` | Adds the starter songbook (`src/features/songs/starter-songbook.ts`, BR-03.12) to every band in the database as that band's first active admin. Works in production, skips songs a band already has, safe to repeat. Admins can do the same under **Settings**. To change the list, edit that file: its test checks every entry and that no song is in it twice |
| `npm run db:seed` | Demo data for a local look at the finished app: dummy members, songs, events, votes and play history, added to the band in the local database (an empty database gets a demo band). Goes through the real services; does nothing on a second run; refuses in production. The dummy sign-ins (login IDs, and emails where a demo member has one) are written to `.data/demo-accounts.json` (git-ignored). Stop the dev server first: the embedded database allows one process at a time. Nothing can be hard-deleted afterwards ([ADR-0012](../adr/0012-archive-instead-of-delete.md)), so copy `.data/pglite` beforehand if you want a way back |

## Code map

See [technical design §3](../architecture/technical-design.md#3-code-structure). Short version: routes in `src/app`, one folder per feature in `src/features`, shared helpers in `src/lib`, tables in `src/features/*/schema.ts` re-exported by `src/db/schema/index.ts`.

Current contents (M0 – M6): `src/config` (app constants, validated env), `src/lib` (`clock`, `result`, `operations` registry, `authz`, `rate-limit`, `form-state`, `auth/*`, `db`, `health`, `utils`), `src/features/members` (schema, validation, service, actions, session guards), `src/features/songs` (schema, validation, service, actions, `url`, components: song row, search box, shared field specs, chord sheet editor and player), `src/lib/text` (normalisation), `src/lib/music` (key helpers), `src/lib/activity` (activity recording), `src/lib/log`, `src/lib/metadata` (provider contract, MusicBrainz adapter, resilience, contact rules, provider resolution, cache table), `src/lib/settings` (deployment-level key/value settings), `src/features/settings` (online-search contact), `src/features/events` (events, setlist and votes: schema, validation, `service.ts` for events and read models, `setlist.ts` for setlist and vote commands, `performance.ts` for recording what was played, actions, components), `src/lib/time` (band time zone conversion), `src/features/home` (Home read model composed from events and songs), `src/lib/backup` (export format, JSON/CSV export, restore, HTTP helpers; routes in `src/app/api/export`; CLI in `scripts/restore.ts`), and derived play statistics in `src/features/songs/stats.ts` and `plays.ts`, online search in `src/features/songs/online-search.ts` with the `song-search-panel` and `add-song-flow` components, `src/components` (`ui`: button, tabs, status dot; `layout`: shell, menu, page header, empty state, avatar; `forms`: generic `ActionForm` with confirm step, `SegmentedForm`, copy field), `src/app` (`(auth)` pages: setup, login, join, reset, no-access; `(app)` pages incl. members and profile; `/api/health`), `src/proxy.ts` (optimistic sign-in redirect), `src/test` (PGlite harness, `createWorld` fixture). Migrations: `drizzle/0000_init_bands.sql`, `0001_auth_and_members.sql`, `0002_songs_and_activity.sql`, `0003_metadata_cache_and_settings.sql`, `0004_events_setlists_votes.sql`, `0005_profiles_login_id_lyrics.sql` (login IDs with a backfill for existing members, profile fields, lyrics link), `0006_drop_song_status.sql`, `0007_song_sheets.sql` (chord sheets, FR-18). Since M6: `src/lib/auth/login-id.ts` (login ID rules and the "no email" placeholder, ADR-0020), `src/lib/avatars` (the built-in profile pictures as text grids) with `components/layout/avatar.tsx` and the members' `avatar-picker`, `src/lib/music/chords.ts` (chord search links, reading a pasted chords link) and `lyrics.ts`, `src/db/migrations.test.ts` (migrations that change existing rows, tested on a database that already has data). Chord sheets ([ADR-0022](../adr/0022-in-app-chord-sheets.md)): `src/lib/music/sheet.ts` (the line rules) and `autoscroll.ts` (scroll arithmetic), `src/features/songs/sheet.ts` (read/save), the components `sheet-lines` (shared renderer), `sheet-editor` and `sheet-player`, the editor page under `(app)` and the play view under the route group `src/app/(play)`, which has no app frame. The cross-feature authorisation matrix test is `src/test/authz.matrix.test.ts`.

## Conventions

- TypeScript strict (`noUncheckedIndexedAccess` on); no `any`. Prettier + ESLint are authoritative.
- Services are framework-free and take `ctx` and a `clock`; never read `Date.now()` directly in services (use `src/lib/clock.ts`).
- Never accept `bandId` from input. Never import auth tables outside `src/lib/auth`.
- A member's email can be absent: outside `src/lib/auth` it is `string | null`. Never read `user.email` yourself (it may hold the internal placeholder); use `getUserSummaries` or `getOwnAccount`. A new mandatory column on a Better Auth table must be declared in `create-auth.ts` (`additionalFields`), or the library refuses to start (ADR-0020).
- A migration that changes or removes existing data gets a test in `src/db/migrations.test.ts` and an ADR; say so in the changelog.
- Every new command → register with `defineOperation` in `src/lib/operations.ts` → it is covered by the authorisation matrix test (M1).
- Schema files use **relative** imports only (drizzle-kit does not resolve `@/`).
- Architecture rules are lint rules (ADR-0007): services/queries/validation cannot import `next`/`react`/actions/components; `lib` cannot import `features`; features reach other features only through `index.ts`.
- Keep `CHANGELOG.md` current; the owner will create git history on upload. After that: [Conventional Commits](https://www.conventionalcommits.org/), one squash-merged pull request per change.

## Writing a database test

```ts
import { createTestDb } from '@/test/pglite';

const { db, close } = await createTestDb(); // fresh in-memory Postgres with the real migrations
// ...assert behaviour and constraints with db...
await close();
```

## Behind a network that inspects HTTPS

Some office networks decrypt HTTPS with their own certificate authority. Windows trusts it; Node.js does not, so on such a network the online song search answers "Online search unavailable" (a direct `fetch` from Node reports `SELF_SIGNED_CERT_IN_CHAIN`). `npm audit signatures` fails for the same reason.

Nothing needs to be done about it. The app is built to work without online search ([ADR-0017](../adr/0017-musicbrainz-search-in-mvp.md): fail soft): add songs by hand, and **Find chords** still works because it is opened by the member's own browser. On a normal network, and on the hosted deployment, online search works as it is. This project does not add any certificate to Node's trust and never switches certificate checking off.

## Dependencies and audit

Policy: [ADR-0018](../adr/0018-dependency-supply-chain-policy.md). `.npmrc` sets `ignore-scripts=true`, so no dependency install script runs. `npm audit` is clean (0 vulnerabilities); a nested `esbuild` under the legacy loader of `drizzle-kit` is pinned through `overrides` in `package.json` to a patched version. Before adding a package, vet it as described in the ADR. Run `npm audit signatures` on an unproxied network before publishing (it fails behind TLS-intercepting proxies).

## Continuous integration (after publishing)

Decision and reasoning: [ADR-0019](../adr/0019-ci-cd-and-dependency-automation.md). Setup: [publishing guide](publishing.md).

- **One workflow**, `.github/workflows/ci.yml`. On a pull request it runs three jobs: `verify` (the steps of `npm run verify`), `smoke` (migrations on a real PostgreSQL, then the production build is started and `/api/health` and a page are requested) and `supply-chain` (`npm audit signatures`, `npm audit`). A fourth job, **CI OK**, passes only if all three did; it is the one check the `main` ruleset requires.
- **On `main`** the same jobs run, then `deploy`: migrations on the production database, `vercel deploy --prod`, a health check of the live site.
- **Trunk-based:** short-lived branch → pull request → squash-merge. `main` is always deployable.
- **Renovate** (`renovate.json`) opens dependency pull requests weekly and merges the low-risk ones itself once CI OK is green. A new direct dependency still needs the vetting in ADR-0018; Renovate only updates what is already there.
- **Changing the pipeline:** workflow and JSON files are Prettier-formatted (`npm run format`). Actions are pinned to a commit hash with the version in a comment; Renovate maintains the pins, so do not replace them with tags. `npm run verify` stays the local equivalent: if it is green, `verify` in CI should be too.

## The member guide and the Help page

`docs/guides/usage.md` is written for band members and is also the site's **Help** page (`/help`, `src/app/help/page.tsx`): the page reads that file when the site is built, so edit the guide and the site follows on the next deployment. It is rendered by `src/lib/markdown` (parser) and `src/components/markdown.tsx` (elements), the project's own reader for a small part of Markdown: headings up to `###`, paragraphs, one-level bullet and numbered lists, tables, fenced code blocks, and `**bold**`, `*italic*`, `` `code` `` and `[links](#anchor)`. Keep the guide inside that: `src/lib/markdown/markdown.test.ts` fails if it uses anything else (a nested list, an image, raw HTML) or a link to a heading that does not exist. Keep it functional too: no environment variables, commands or file names.

## Definition of done (every change)

1. Code + tests (service-level for rules, constraint tests for DB rules).
2. `npm run verify` is green.
3. Spec/guide updated; **ADR added** if a hard-to-reverse decision was made.
4. `CHANGELOG.md` updated under *Unreleased*.
5. Traceability table row updated.
