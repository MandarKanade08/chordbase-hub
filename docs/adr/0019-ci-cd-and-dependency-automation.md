---
status: accepted
date: 2026-12-13
decision-makers: project owner
---

# CI/CD on GitHub Actions with Renovate auto-merge

## Context and Problem Statement

The owner is about to publish the repository on GitHub. Until now every gate ran only through `npm run verify` on one machine, deployment was a manual step, and dependencies were updated by hand ([ADR-0018](0018-dependency-supply-chain-policy.md) lists "not auto-updating" as a mitigation). The owner wants a pipeline that checks every change, keeps dependencies current without attention, and deploys by itself when the checks pass. How do we get that without weakening the supply-chain policy or adding paid services?

## Decision Drivers

* A change reaches production only after every gate has passed on that exact commit
* Dependencies stay current with almost no manual work, and a bad release still cannot slip in unseen
* Free for a hobby project; open-source tooling ([ADR-0010](0010-free-tier-hosting.md))
* One person maintains this: few moving parts, nothing to remember
* Least privilege: no secret is exposed to pull requests

## Considered Options

* GitHub Actions for checks **and** deployment (Vercel CLI), Renovate for updates
* GitHub Actions for checks only; Vercel's own Git integration deploys every push
* Dependabot instead of Renovate
* Keep everything manual

## Decision Outcome

Chosen option: "GitHub Actions for checks and deployment, Renovate for updates", because it is the only option in which the deploy step *depends on* the checks instead of running beside them.

**Branching: trunk-based.** `main` is the only long-lived branch and is always deployable. Work happens on short-lived branches merged by squash through a pull request. A ruleset on `main` requires one status check, **CI OK**.

**Pipeline** ([`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)), one workflow:

| Job | What it proves |
|---|---|
| `verify` | The gates of `npm run verify`: lint, types, formatting, tests with the coverage gate, build, docs links, lockfile policy |
| `smoke` | The migrations apply to an empty **real PostgreSQL** (and a second run changes nothing); the production build starts against it; `/api/health` reports the database up; a server-rendered page renders |
| `supply-chain` | `npm audit signatures` (registry signatures) and `npm audit` for production dependencies (fails on high or critical) |
| `ci-ok` | All of the above succeeded. This is the only required check, so jobs can change without editing repository settings |
| `deploy` | Only on `main` (a push, or the workflow started by hand there), only after `ci-ok`, only when the repository variable `DEPLOY_ENABLED` is `true`: apply migrations to the production database, deploy with the Vercel CLI, then poll the live `/api/health` |

Vercel's Git integration is switched off in [`vercel.json`](../../vercel.json) (`git.deploymentEnabled: false`), so GitHub Actions is the only path to production. Vercel builds from the uploaded source with the variables stored in the Vercel project; the only production secrets GitHub holds are the Vercel token and ids and the database URL for migrations, all scoped to the `production` environment, which pull requests cannot reach.

**Migrations run in the deploy job, before the deploy.** This replaces "run `db:migrate` from your machine" in the earlier deployment guide. The existing rule that a migration must work with the previous release is what makes this order safe: if the deploy fails after the migration, the old release keeps running.

**Dependency updates: Renovate** ([`renovate.json`](../../renovate.json)), run by the Renovate GitHub App.

| Update | Handling |
|---|---|
| Minor and patch of a package at 1.0 or above | Merged automatically when CI OK is green |
| Patch of a 0.x package | Merged automatically when CI OK is green |
| Minor of a 0.x package; every major | Pull request, merged by a person |
| `better-auth` (any update) | Pull request, merged by a person: it guards every sign-in and a release can need a migration |
| Pinned digests of GitHub Actions and the CI database image | Merged automatically |
| Lock file maintenance (monthly refresh of transitive packages) | Pull request, merged by a person (see below) |
| Security fixes | Raised immediately, outside the schedule and the waiting period; merged by the rules above |

**This amends ADR-0018.** "Not auto-updating" is replaced by these controls, which do the same job:

1. **Seven-day waiting period** for every npm release before Renovate proposes it. Hijacked releases are typically found and removed within days; this is the same window ADR-0018 used for its manual review.
2. **The whole pipeline runs on every update**, including `deps:check` (registry source, integrity, install scripts, licences, deprecations), signature verification and the audit. An update that adds an install script or a licence outside the allow-list fails and waits for a person.
3. **Install scripts never run** (`.npmrc`), in CI and on Vercel as well as locally.
4. **Lock file maintenance is not merged automatically**, because Renovate cannot apply the waiting period to transitive packages there: it leaves that to npm.
5. **GitHub Actions are pinned to commit hashes**, and Renovate keeps the pins current.

### Consequences

* Good, because a red check stops both the merge and the deploy; nothing reaches production untested.
* Good, because routine updates need no attention, and the ones that can break things still get a person.
* Good, because the same migrations are proven on real PostgreSQL before they touch production.
* Bad, because a new high-severity advisory in a production dependency turns CI red for every pull request until the fix is merged. This is intended (ADR-0018: such findings block a release); Renovate raises the fix at once.
* Bad, because production now depends on three stored credentials (Vercel token, Vercel ids, database URL) that must be rotated by hand.
* Residual risk: a malicious release that stays undetected for more than seven days and passes every gate. Accepted; no free control closes it.
* Neutral: no preview deployments (as before, ADR-0010). A pull request is judged by CI, not by a preview URL.

### Confirmation

* The ruleset on `main` requires **CI OK**; a pull request with a failing job cannot be merged, by a person or by Renovate.
* The `deploy` job lists `ci-ok` in `needs`; it cannot start otherwise.
* The deploy job fails if the live `/api/health` does not report `"db":"ok"`.
* [Publishing guide](../guides/publishing.md) lists the repository settings that these points rely on.

## Pros and Cons of the Options

### Vercel Git integration deploys every push

* Good, because there is nothing to configure and no token to store.
* Bad, because the deployment starts in parallel with CI rather than after it, and migrations stay manual.

### Dependabot instead of Renovate

* Good, because it is built into GitHub.
* Bad, because merging its pull requests automatically needs an extra workflow that holds write permission, and it cannot keep the Vercel CLI version written in the workflow current.

### Keep everything manual

* Good, because nothing changes without a person.
* Bad, because updates and deployment checks depend on memory, which is what ADR-0018 set out to avoid for the other gates.

## More Information

* Tooling and licences: GitHub Actions `actions/checkout` and `actions/setup-node` (MIT), Renovate (AGPL-3.0), Vercel CLI (Apache-2.0), PostgreSQL (PostgreSQL Licence). GitHub and Vercel themselves are hosted services, as already accepted in ADR-0010. Renovate can also be self-hosted from a workflow (`renovatebot/github-action`) if the hosted app is ever unwanted; the same `renovate.json` applies.
* Revisit if: preview deployments become wanted (needs a database per preview); the band grows enough to want a staging environment; Vercel or Neon free tiers change (ADR-0010).
