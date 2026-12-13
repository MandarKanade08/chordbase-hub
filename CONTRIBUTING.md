# Contributing

This is a small project; the process is deliberately light but strict about three things: **tests, docs and decisions**.

## Workflow

1. Read the [development guide](docs/guides/development.md) and [technical design](docs/architecture/technical-design.md).
2. For a new feature follow [Adding a feature](docs/guides/adding-a-feature.md). For a bug, write a failing test first.
3. Make the change in the proper feature folder; keep dependency directions ([ADR-0007](docs/adr/0007-feature-module-architecture.md)).
4. Run `npm run verify` — it must pass. On GitHub the same gates run on every pull request, and the check **CI OK** must be green before a merge ([ADR-0019](docs/adr/0019-ci-cd-and-dependency-automation.md)).
5. Update docs and add an ADR if you made a hard-to-reverse decision.
6. Add a line to `CHANGELOG.md` under *Unreleased* ([Keep a Changelog](https://keepachangelog.com/)).

## Branches and pull requests

Trunk-based: `main` is the only long-lived branch and every green commit on it is deployed. Work on a short-lived branch (`feat/…`, `fix/…`, `docs/…`), open a pull request early, keep it small, squash-merge it. Dependency updates are opened by Renovate; do not bump versions by hand unless you are adding a new dependency (vet it first: [ADR-0018](docs/adr/0018-dependency-supply-chain-policy.md)).

## Definition of done

- [ ] Behaviour matches the spec (or the spec was updated in the same change)
- [ ] Tests for every acceptance criterion touched; authorisation matrix updated for new operations
- [ ] `npm run verify` green
- [ ] Docs updated (spec, usage/deployment guide, traceability row)
- [ ] ADR added/updated for decisions
- [ ] CHANGELOG entry (mention migrations)
- [ ] No secrets, tokens or real member data committed

## Style

TypeScript strict, ESLint + Prettier (`.editorconfig` respected). Conventional, descriptive names. Prefer small pure functions for rules; keep React components presentational.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/): `feat(songs): add duplicate guard`, `fix(setlists): keep positions contiguous`, `docs(adr): add ADR-0016`.

## Security

Never commit `.env*` (except `.env.example`). Report vulnerabilities privately rather than in a public issue: see [SECURITY.md](SECURITY.md).
