# Documentation Index

| Area | Document | Answers |
|---|---|---|
| **Spec** | [00 Overview and scope](spec/00-overview-and-scope.md) | Goals, non-goals, users, constraints, Definition of Done, changes vs. `idea.md`, glossary |
| | [01 Functional requirements](spec/01-functional-requirements.md) | FR-01…FR-19 (FR-05, FR-11 retired) with user stories, rules, acceptance criteria |
| | [02 Non-functional requirements](spec/02-non-functional-requirements.md) | Cost, performance, security, accessibility, maintainability |
| | [03 Screens and UX](spec/03-screens-and-ux.md) | Navigation (Home · Songbook · Events), routes, screen behaviour |
| | [04 Data model](spec/04-data-model.md) | Tables, constraints, derived stats, normalisation |
| | [05 Operation contracts](spec/05-api-contracts.md) | Server Actions, queries, results, authorisation matrix |
| | [06 Test strategy](spec/06-test-strategy.md) | Tooling, pyramid, gates, DoD e2e |
| | [07 Roadmap and traceability](spec/07-roadmap-and-traceability.md) | Milestones M0–M7, phases 2–3, FR→test map, open questions |
| **Decisions** | [ADR index](adr/README.md) | Why each technical decision was made (MADR) |
| **Architecture** | [Technical design](architecture/technical-design.md) | Context, stack, code structure, security, extension points |
| **Guides** | [Publishing](guides/publishing.md) · [Deployment](guides/deployment.md) · [Member guide](guides/usage.md) · [Development](guides/development.md) · [Adding a feature](guides/adding-a-feature.md) | Publish, operate, use, build, extend |
| **Project** | [CHANGELOG](../CHANGELOG.md) · [CONTRIBUTING](../CONTRIBUTING.md) · [SECURITY](../SECURITY.md) | History, process, reporting a vulnerability |

Origin brainstorm: [`idea.md`](../idea.md) (kept unchanged). Where the spec differs from it, see [00 §8](spec/00-overview-and-scope.md#8-changes-versus-ideamd).

## Conventions

- Markdown, relative links, one H1 per file. Requirement ids (`FR-`, `NFR-`, `BR-`, `AC-`) are stable; never reuse an id.
- Specs describe **behaviour**; ADRs describe **why**; the technical design describes **how**; guides describe **doing**.
- A change is not done until the docs it affects are updated.
