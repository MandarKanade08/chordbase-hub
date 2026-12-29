# Architecture Decision Records

ADRs use the [MADR](https://adr.github.io/madr/) format (see [`0000-template.md`](0000-template.md)). One decision per file, numbered, never rewritten after acceptance — supersede instead.

**When to write one:** the decision is hard to reverse, affects more than one feature, or a future contributor would reasonably ask "why did we do it this way?". Write it in the same change as the code.

**Statuses:** `proposed` → `accepted` → (`deprecated` | `superseded by ADR-NNNN`). A decision that changes in part is **amended** by a newer ADR: the older file keeps its text and gets a note pointing to the newer one (front-matter `amended-by`). Pre-implementation ADRs are `accepted` as *design decisions*; any that turn out wrong at build time are superseded, not edited.

| # | Title | Status |
|---|---|---|
| [0001](0001-documentation-format.md) | Documentation as Markdown with MADR ADRs | accepted |
| [0002](0002-single-fullstack-nextjs-app.md) | Single full-stack Next.js (TypeScript) application | accepted |
| [0003](0003-database-and-orm.md) | PostgreSQL with Drizzle ORM (Neon in prod, PGlite in tests) | accepted |
| [0004](0004-authentication.md) | Better Auth, email + password, admin-issued invite/reset links *(sign-in identifier changed by 0020)* | accepted, amended by 0020 |
| [0005](0005-authorization-model.md) | Server-side guard, two roles, band scoping | accepted |
| [0006](0006-song-suggestion-performance-separation.md) | Separate Song and Performance; derive history *(Suggestion part removed by 0016; song status removed by 0021)* | accepted, amended by 0016, 0021 |
| [0007](0007-feature-module-architecture.md) | Feature-module architecture | accepted |
| [0008](0008-open-songbook.md) | Open Songbook (every song enters the Songbook) | accepted |
| [0009](0009-metadata-provider-interface.md) | Pluggable song-metadata provider interface | accepted, amended by 0017 |
| [0010](0010-free-tier-hosting.md) | Free-tier hosting: Vercel Hobby + Neon Free | accepted |
| [0011](0011-testing-strategy.md) | Testing strategy: Vitest + PGlite + Playwright | accepted |
| [0012](0012-archive-instead-of-delete.md) | Archive instead of delete | accepted |
| [0013](0013-mobile-first-ui.md) | Mobile-first UI with Tailwind and shadcn/ui; PWA later *(installable part built by 0026)* | accepted, amended by 0026 |
| [0014](0014-setlist-ordering.md) | Setlist ordering: integer positions, deferrable unique, transactional reorder | accepted |
| [0015](0015-server-actions-and-service-layer.md) | Server Actions over a service layer; no public REST API | accepted |
| [0016](0016-event-scoped-informational-votes.md) | Event-scoped, informational votes instead of a Suggestions board | accepted |
| [0017](0017-musicbrainz-search-in-mvp.md) | MusicBrainz song search ships in the MVP | accepted |
| [0018](0018-dependency-supply-chain-policy.md) | Dependency supply-chain policy *("not auto-updating" replaced by 0019)* | accepted, amended by 0019 |
| [0019](0019-ci-cd-and-dependency-automation.md) | CI/CD on GitHub Actions with Renovate auto-merge | accepted |
| [0020](0020-login-id-and-optional-email.md) | Sign in with a login ID; email becomes optional | accepted |
| [0021](0021-remove-song-status.md) | Remove the song status and the readiness built on it | accepted |
| [0022](0022-in-app-chord-sheets.md) | Chord sheets inside the app: plain text, own renderer, no library *(wrapping and ChordPro added by 0025)* | accepted, amended by 0025 |
| [0023](0023-three-event-statuses.md) | Three event statuses: Upcoming, Done, Cancelled | accepted |
| [0024](0024-personal-playlists.md) | Personal playlists: owned by one member, referencing the band's songs | accepted |
| [0025](0025-wrapped-sheets-and-chordpro.md) | Chord sheets that fit a phone: chords attached to words when shown, ChordPro read by our own parser *(more chord spellings and shapes added by 0028)* | accepted, amended by 0028 |
| [0026](0026-installable-web-app.md) | Installable web app: a manifest and our own icons, no service worker yet | accepted |
| [0027](0027-activity-page-for-admins.md) | The activity log is shown on a page for admins, not as a feed for everyone | accepted |
| [0028](0028-chord-shapes.md) | Chord shapes for guitar and keys: worked out from the chord's name, nothing stored, no library | accepted |
| [0029](0029-bulk-upload-from-a-list.md) | Bulk upload: a pasted list or CSV file, reviewed in the browser, no public API and no library | accepted |

New ADR: copy the template, take the next number, add a row above.
