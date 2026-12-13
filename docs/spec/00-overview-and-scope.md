# 00 — Overview and Scope

| | |
|---|---|
| **Status** | Draft v0.3 — ready for review |
| **Product / repository name** | ChordBase Hub (`chordbase-hub`) |
| **Source** | [`idea.md`](../../idea.md) (original brainstorm; kept unchanged as history) |
| **Audience** | The author, and any coding agent or contributor implementing the spec |

## 1. Purpose

ChordBase Hub is a small shared workspace for one band of about five people. It replaces WhatsApp threads and spreadsheets for three jobs:

| Job | What members do |
|---|---|
| **Find and collect** | Search songs (including online via MusicBrainz), keep one shared Songbook with chord and lyrics links and play counts |
| **Prepare** | Build setlists for events; see who is interested in each song |
| **Remember** | Record what was actually played — when, in which key, and how it went |

## 2. Goals

| ID | Goal | How we judge it |
|---|---|---|
| G-1 | **Practically usable** in real rehearsals, on a phone, one-handed | The Definition of Done scenario in [§7](#7-definition-of-done-acceptance-scenario) passes end to end |
| G-2 | **Free to host and maintain** at very low traffic | Runs on free tiers only ([ADR-0010](../adr/0010-free-tier-hosting.md)); no paid service is required to operate |
| G-3 | **Documentation is a first-class deliverable**, built alongside the code | Every design decision has an ADR; every feature has spec, guide and test references ([§6](#6-documentation-policy)) |
| G-4 | **Adding a feature is a small task** | Feature-module structure and the "add a feature" recipe ([ADR-0007](../adr/0007-feature-module-architecture.md), [guide](../guides/adding-a-feature.md)) |
| G-5 | **Everything stays local until the owner publishes** | No remote git, CI or deploy actions are performed during the build ([§5](#5-working-constraints)) |

## 3. Non-goals (this version)

- Multiple bands per user, public sign-up, or a public band page (the data model is multi-band-ready; the product is not).
- Complex RBAC. Two roles only.
- A separate suggestions board, suggestion statuses, vote-driven decisions, or discussion threads (removed in v0.3, [ADR-0016](../adr/0016-event-scoped-informational-votes.md)).
- A dedicated rehearsal view (removed in v0.3; chord links live on each setlist row).
- Email notifications, push notifications, chat.
- Scraping chord websites. Chords are user-pasted URLs.
- Audio/video hosting, chord-sheet rendering or transposition.
- AI features (Phase 3). Only the provider *interface* exists.
- Billing, analytics, tracking or telemetry of any kind.

## 4. Users

| Persona | Description | Needs |
|---|---|---|
| **Admin** | The member who created the band | Invite/remove members, band settings, archive/restore, export data |
| **Member** | Any of the other ~4 musicians | Everything music-related, equally with the admin |

Members are on phones during rehearsal and on desktops while planning.

## 5. Working constraints

1. **Local only.** During the build: no `git init`/commit, no remote pushes, no hosted-service sign-ups, no deploys, no telemetry. The owner will upload the repo to GitHub and deploy manually following [`docs/guides/deployment.md`](../guides/deployment.md).
2. **Development and tests need no accounts.** The database for dev/tests runs in-process (PGlite) or in local Docker; the MusicBrainz provider is faked in tests (recorded fixtures), so the suite makes no network calls. The only outbound call the running app ever makes is the MusicBrainz search, which can be switched off.
3. **Free forever tiers only** for production (Vercel Hobby, Neon Free; MusicBrainz is free for non-commercial use). Their limits are acceptable for a five-person hobby band ([ADR-0010](../adr/0010-free-tier-hosting.md)).
4. **Standard repository layout**: README, CONTRIBUTING, CHANGELOG, `.editorconfig`, `.gitignore`, `.env.example`, `docs/`.

## 6. Documentation policy

| Artifact | Location | When it is written |
|---|---|---|
| Specs (this folder) | `docs/spec/` | Before implementation; updated when behaviour changes |
| ADRs (MADR format) | `docs/adr/` | **In the same change** as any decision that is hard to reverse or that a future contributor would question |
| Technical design | `docs/architecture/` | Updated with each structural change |
| Guides (usage, deployment, development, adding a feature) | `docs/guides/` | Written/verified as each milestone lands |
| Changelog | `CHANGELOG.md` (Keep a Changelog) | Each milestone |

Definition of done for any change: code + tests + doc updates (+ ADR if a decision was made). See [CONTRIBUTING.md](../../CONTRIBUTING.md). Requirement ids are stable: withdrawn ids are retired, never reused.

## 7. Definition of Done (acceptance scenario)

The MVP is complete when this workflow runs **without WhatsApp or a spreadsheet**, and is automated as an end-to-end test ([06-test-strategy](06-test-strategy.md)):

1. Admin sets up the band and invites four members; all five sign in.
2. Arjun adds three songs: two by picking MusicBrainz search results, one manually.
3. Neha creates the event and adds songs to its setlist from the unified search; Zoya adds one that is already in the Songbook (a duplicate is detected and the existing song is reused, no second record).
4. All five members register their vote on songs in the event setlist; one member changes theirs. Votes are visible to everyone and change nothing else.
5. Maya reorders the setlist and sets planned keys.
6. During rehearsal, Dev opens the event on his phone and opens chord links straight from the setlist.
7. Afterwards, any member marks songs played/skipped and records the actual keys.
8. Anyone opens the Songbook and sees when those songs were last played.

Invariants throughout: no unnecessary duplicate songs; all members see the same data; votes can change; a song can appear in many events without losing history; editing one performance never alters another; every screen is usable at 360 px width; the app remains fully usable if MusicBrainz is unreachable.

## 8. Changes versus `idea.md`

`idea.md` is the brainstorm; where it is ambiguous or contradicts the goals above, this spec decides. Deliberate changes:

| # | `idea.md` said | This spec says | Why |
|---|---|---|---|
| C-1 | Clerk + Neon + Vercel | Better Auth + Drizzle/Postgres on Neon + Vercel, behind swappable boundaries | Clerk is hosted-only, so tests and development would need an external account; goal G-5. [ADR-0004](../adr/0004-authentication.md) |
| C-2 | Admin "invites" members (implied email) | **Invite links** the admin copies and shares; no email service | Email delivery needs SMTP/domain; not free-friendly. Password reset also by admin-issued link |
| C-3 | Rehearsal mode in Phase 2 | **No rehearsal view.** Chord/video links and notes sit on every setlist row | Owner decision v0.3: not required |
| C-4 | Songs suggested generally or per event on a Suggestions board, with statuses, votes driving decisions, and comments | **No Suggestions section.** Adding a song to an event's setlist is the proposal; members may register an *Interested / Not interested* vote **on that setlist entry**, shown to everyone, **view only** | Owner decision v0.3; simpler, nothing else depends on votes. [ADR-0016](../adr/0016-event-scoped-informational-votes.md) |
| C-5 | Backups "strategy" only | **Admin JSON/CSV export in MVP** | Free DB tiers give limited recovery; user-owned export is the safety net |
| C-6 | Songbook open vs. approved-only left as a question | **Every song enters the Songbook** | Recommended in `idea.md`; transparency over curation. [ADR-0008](../adr/0008-open-songbook.md) |
| C-7 | Songbook status "Suggested, Learning, Ready, Archived" (then amended to New) | **New, Learning, Ready**, plus archived as a separate flag | Follows the refinement in `idea.md` §9 |
| C-8 | Activity feed in Phase 2 | Activity **events are recorded from MVP**; the feed UI is Phase 2 | Retro-fitting history is impossible; recording is cheap |
| C-9 | MusicBrainz search in Phase 2 | **MusicBrainz search in the MVP** (Phase 1), behind a provider interface, cached, rate-limited, fail-soft | Owner decision v0.3: search is a core part of adding songs. [ADR-0017](../adr/0017-musicbrainz-search-in-mvp.md) |
| C-10 | Admin-only: manage members, settings, archive/restore | Unchanged; all other music activity is for every member | Same as `idea.md` |

## 9. Glossary

| Term | Meaning |
|---|---|
| **Song** | A canonical record in the band's Songbook. Exists once per song/arrangement. |
| **Event** | A rehearsal, jam, gig or other occasion with a date. |
| **Setlist** | The ordered items of one Event (not a separate table). |
| **Setlist item** | One song slot in an event: planned key, status Planned/Played/Skipped, actual key, notes, and members' votes. Adding a song to the setlist is how it is proposed. |
| **Vote** | A member's *Interested* / *Not interested* on a setlist item. "No vote" = no row. Informational only. |
| **Performance** | A setlist item with status *Played*. Play history is *derived* from these. |
| **Candidate** | A song search result from the online provider (MusicBrainz); a proposal that is saved only after the member confirms. |
| **Band** | The tenant. Every business row carries `band_id`. |
| **Key** | Musical key stored as text, e.g. `G`, `F#m`, `Bb` (see [04-data-model](04-data-model.md#musical-key-format)). |
