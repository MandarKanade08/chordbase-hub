# ChordBase Hub

A small shared workspace for a band: **find** songs (including online search via MusicBrainz) and keep one shared Songbook, **prepare** setlists for events and see who is interested in each song, and **remember** what was actually played — when, in which key, and how it went. Built to be used on a phone (it installs to the home screen with its own icon), and to cost nothing to run.

> **Project status: milestones M0 (scaffold), M1 (auth and members), M2 (Songbook), M3 (online song search), M4 (events, setlists and votes), M5 (performance and history) and M6 (Home, settings, export) complete.** The spec, ADRs, technical design and guides are in [`docs/`](docs/README.md); features arrive milestone by milestone ([roadmap](docs/spec/07-roadmap-and-traceability.md)). This repository is local-only until its owner publishes it; the CI/CD pipeline and dependency automation are ready for that day ([publishing guide](docs/guides/publishing.md)).

## Highlights (MVP)

- One shared **Songbook** with duplicate detection, search and filters; every song shows how often it was played
- **Bulk upload** of songs from a pasted list or a CSV file, reviewed before anything is added
- **Chord sheets** typed or pasted into the app (plain text or ChordPro), medleys included, with a full-screen play view that scrolls by itself, transposes, shows chord shapes for guitar and keys, wraps lines on a phone and can finish with the song
- **Chords and lyrics links** on every song, one-tap searches for them, and **quick add** by pasting an Ultimate Guitar link
- **Online song search** (MusicBrainz) while adding songs: Songbook matches first, then online results, or add manually
- **Events and setlists** with drag-and-drop (and button) reordering, planned keys, the length of the set, chord/lyrics/YouTube/Spotify links on every row; start from an earlier setlist, copy the setlist as text for the group chat, download the event for a calendar
- **Votes on setlist songs**: each member can mark *Interested / Not interested*; everyone can see them (view only)
- **Performance tracking**: played / skipped, actual key, notes; history derived automatically
- Invite-link onboarding, sign-in with a **login ID** (email optional), member profiles with a picture, instruments and bio, two roles (admin/member), an activity page for admins, data export

## Stack

Next.js (TypeScript) · Tailwind + shadcn/ui · PostgreSQL + Drizzle · Better Auth · Vitest + PGlite · hosted free on Vercel Hobby + Neon Free · GitHub Actions + Renovate. Why: see the [ADRs](docs/adr/README.md).

## Documentation

| Read this | For |
|---|---|
| [docs/README.md](docs/README.md) | Index of everything |
| [Spec](docs/spec/00-overview-and-scope.md) | What we are building and why; requirements, data model, contracts, tests |
| [ADRs](docs/adr/README.md) | Every technical decision and its reasoning |
| [Technical design](docs/architecture/technical-design.md) | How it is structured |
| [Publishing guide](docs/guides/publishing.md) | Putting it on GitHub: CI/CD, Renovate, repository settings |
| [Deployment guide](docs/guides/deployment.md) | Free hosting step by step |
| [Member guide](docs/guides/usage.md) | The help manual to share with the band: every feature, step by step, nothing technical |
| [Development guide](docs/guides/development.md) | Run, test, contribute |
| [Adding a feature](docs/guides/adding-a-feature.md) | The small-change recipe |

## Quick start

Requires Node.js 22 (22.13 or newer). No database or accounts needed for development.

```powershell
npm ci
copy .env.example .env.local
npm run db:migrate
npm run dev
```

On a Mac or Linux the second line is `cp .env.example .env.local`; the rest is the same.

Then open http://localhost:3000. Run `npm run verify` before every change is considered done; see the [development guide](docs/guides/development.md).

## Privacy

No analytics, trackers or third-party scripts. Data is visible only to band members and stays in your own database. The only outbound request the server makes is the optional MusicBrainz song search, which sends the search text only (switch off with `MUSIC_SEARCH_PROVIDER=none`). **Find chords** and **Find lyrics** are ordinary links to a search (Ultimate Guitar, a web search): nothing is sent until a member follows one in their own browser. Profile pictures are drawings built into the app; nothing is uploaded or loaded from elsewhere.

## License

Not yet chosen — the owner selects one when publishing (see open question Q-1 in the [roadmap](docs/spec/07-roadmap-and-traceability.md#open-questions-answered-by-adopting-the-defaults-2026-12-09)).
