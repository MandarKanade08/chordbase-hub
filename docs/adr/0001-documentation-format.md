---
status: accepted
date: 2026-12-09
decision-makers: project owner
---

# Documentation as Markdown with MADR ADRs

## Context and Problem Statement

Goal G-3 requires all documentation (spec, ADRs, technical docs, guides) to live in the repo, be built alongside the code, and make adding features easy. The owner asked for a standard format ("okf formats" in the request; confirmed as Markdown + MADR when asked).

## Decision Drivers

* Renders natively on GitHub with no tooling or hosting cost
* Diff-friendly, reviewable, editable by humans and coding agents
* Widely recognised ADR template

## Considered Options

* Markdown in `docs/` with MADR for ADRs
* Diátaxis-structured docs site (Docusaurus/MkDocs)
* Wiki / external tool (Notion, Confluence)

## Decision Outcome

Chosen: **Markdown in `docs/` with MADR ADRs**. Layout: `docs/spec` (what), `docs/adr` (why), `docs/architecture` (how), `docs/guides` (usage, deployment, development, adding a feature). A docs site generator can be added later without moving files.

### Consequences

* Good: zero cost, zero tooling, versioned with code.
* Bad: no search/navigation beyond GitHub's; mitigated by `docs/README.md` index and relative links.
* Follow-up: link check in `npm run verify` (markdown link checker) from M0.

### Confirmation

`verify` runs a relative-link check; CONTRIBUTING's definition of done requires doc updates and an ADR when a decision is made.

## More Information

Revisit if the docs exceed ~40 files or non-developers need to read them (then add MkDocs/Docusaurus on GitHub Pages — free).
