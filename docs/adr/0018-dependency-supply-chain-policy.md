---
status: accepted
date: 2026-12-09
decision-makers: project owner
amended-by: ADR-0019
---

# Dependency supply-chain policy

## Context and Problem Statement

The app is built from open-source npm packages (about 610 in the lockfile for M0). Installing a package runs code on the developer machine and ships code to production, so every dependency is a trust decision. How do we keep that risk small and *checkable* without a paid scanner?

## Decision Drivers

* Free, offline-capable, reproducible checks
* Protect against known vulnerabilities, install-time malware, typosquatting and hijacked releases
* Keep the dependency set small and standard (G-5)
* Checks must run in `npm run verify`, not rely on memory

## Considered Options

* Trust the lockfile only
* Policy of vetting + automated lockfile gate + `.npmrc` hardening
* Paid SCA tooling or a private registry

## Decision Outcome

Chosen: **vet, harden, gate.**

1. **Vet before adding.** Before a new direct dependency: check licence, repository, maintainers, publish history, weekly downloads, install scripts and transitive additions (`npm install <pkg> --package-lock-only --ignore-scripts` in a scratch copy, then diff the lockfile). Prefer a few well-known, widely used packages. Record non-obvious choices in an ADR.
2. **`.npmrc` hardening.** `ignore-scripts=true`: no dependency install script ever runs. The only packages shipping one (`esbuild`, `fsevents`) work without it because platform binaries arrive as optional dependencies. `audit-level=high`.
3. **Committed lockfile with integrity hashes**; install with `npm ci`.
4. **Automated gate `npm run deps:check`** (part of `verify`, offline, unit-tested): every locked package must resolve from `registry.npmjs.org` and carry an integrity hash (no git or URL dependencies); install scripts only for the allow-list; no unreviewed deprecated packages; licences from an allow-list (LGPL only for optional `@img/sharp-*` binaries that Next.js uses for image optimisation and that are linked dynamically).
5. **`npm run audit`** (needs network) before every release. High or critical findings block a release; moderate dev-only findings are fixed with `overrides` when a safe version exists, otherwise documented in the development guide.
6. **No telemetry from dependencies**: Next.js telemetry disabled (`npx next telemetry disable`); Better Auth telemetry is off by default and is also disabled explicitly in code.

## Vetting record

M0 baseline (2026-12-09): 0 known vulnerabilities after one override (nested `esbuild` pinned to 0.25.12 under `@esbuild-kit/core-utils`); no git/URL dependencies; no missing integrity hashes; no non-allow-listed install scripts; no unaccepted deprecations. Releases published within the preceding seven days (61 packages) were compared with their predecessors: no new install scripts, no unexplained publisher changes; releases are published by CI (GitHub Actions) or the long-standing maintainer.

Better Auth 1.7.30 (added at M1): MIT, 26 additional packages (all MIT or 0BSD), no install scripts, no vulnerabilities reported; its telemetry package is disabled unless `BETTER_AUTH_TELEMETRY` or `telemetry.enabled` is set; code references only identity-provider hosts that are used when a social provider is configured (we configure none).

## Consequences

* Good: supply-chain posture is explicit, repeatable and enforced in CI-equivalent local checks.
* Good: unknown packages cannot sneak in through a lockfile change without failing `deps:check`.
* Bad: a legitimate new licence or install script needs a conscious allow-list edit (intended friction).
* Bad: `npm audit signatures` could not be run on this machine (a TLS-intercepting proxy breaks Sigstore verification); run it on a normal network before publishing.
* Residual risk: a malicious *new* version of an allowed package. Mitigated by `npm ci` with a lockfile, manual review of lockfile diffs, and not auto-updating.
