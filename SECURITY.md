# Security Policy

## Supported versions

Only the latest commit on `main` is supported; it is what runs in production.

## Reporting a vulnerability

Please do **not** open a public issue. Use GitHub's private reporting instead: on the repository page open **Security → Report a vulnerability**. Include what you found, how to reproduce it and what an attacker could gain.

You can expect a first answer within seven days. This is a hobby project maintained by one person, so fixes are made as time allows; a confirmed vulnerability takes priority over everything else.

## How the project protects itself

- No secrets in the repository: see `.env.example` and [CONTRIBUTING](CONTRIBUTING.md#security).
- Dependencies: [supply-chain policy (ADR-0018)](docs/adr/0018-dependency-supply-chain-policy.md) and [automated updates (ADR-0019)](docs/adr/0019-ci-cd-and-dependency-automation.md).
- Application security requirements: [non-functional requirements](docs/spec/02-non-functional-requirements.md).
