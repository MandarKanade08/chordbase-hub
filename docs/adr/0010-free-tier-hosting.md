---
status: accepted
date: 2026-12-09
decision-makers: project owner
---

# Free-tier hosting: Vercel Hobby + Neon Free

## Context and Problem Statement

Goal G-2: free to host and maintain at very low usage, with no service that disappears when the band is idle for a while.

## Decision Drivers

* $0 operating cost, no card-on-file needed
* No manual keep-alive or maintenance
* Next.js-native hosting; standard Postgres underneath
* Escape hatch if limits or terms change

## Considered Options

* Vercel Hobby + Neon Free
* Render / Fly.io / Railway (container hosting)
* Supabase free
* Self-host on a home machine/VPS

## Decision Outcome

Chosen: **Vercel Hobby (app) + Neon Free (Postgres).**

* Neon scales compute to zero after idle and resumes on the next connection (a short cold start) rather than pausing the project; free tier includes 1 GB storage per project and a monthly compute-hour allowance (verify current numbers at deploy time). Our estimated data is far below the cap.
* Vercel Hobby is for **non-commercial, personal use** — a hobby band app qualifies; documented in NFR-20.
* No keep-alive pings (they would burn compute hours for no benefit).
* No custom domain required (`*.vercel.app` works); HTTPS included.

### Consequences

* Good: free, auto-HTTPS, preview-less simple deploy from GitHub, zero servers to patch.
* Bad: free-tier policies can change; cold start after idle; non-commercial restriction.
* Mitigation: app is a standard Next.js + Postgres app, platform code isolated in `src/lib/platform/`; admin export (FR-12); documented [migration paths](../guides/deployment.md#moving-elsewhere) (any Postgres + any Node host or Docker).

### Confirmation

Deployment guide uses only free services; `docker-compose.yml` for local/self-host is provided at M7 to prove portability.

## More Information

Facts re-checked 2026-12-09 against provider docs summaries; re-verify at deployment. Revisit if either free tier changes materially.
