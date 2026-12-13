---
status: accepted
date: 2026-12-09
decision-makers: project owner
amended-by: ADR-0020
---

# Better Auth, email + password, admin-issued invite and reset links

## Context and Problem Statement

Members sign in with email and password (FR-01). The original brainstorm proposed Clerk. We need authentication that is free, works fully offline in tests without external accounts (G-5, NFR-15), keeps data in our own database, and does not need an email provider (free-friendly).

## Decision Drivers

* No hosted-only dependency; local tests without accounts
* Free forever at ≤ 8 users
* Sessions stored in our DB so deactivating a member takes effect immediately
* Maintained library with first-class Next.js and Drizzle support
* No SMTP: password reset and invitations must work without sending email

## Considered Options

* Better Auth (email/password, Drizzle adapter, DB sessions)
* Auth.js (NextAuth v5)
* Clerk (hosted)
* Roll our own

## Decision Outcome

Chosen: **Better Auth** with email + password, database sessions, and **admin-issued links**: the admin generates an invite or reset link (random 256-bit token, SHA-256 hash stored, single-use, 7-day expiry) and shares it through the band's usual channel. The library sits behind `src/lib/auth/`; the rest of the app only sees `requireMember()` / `requireAdmin()`.

Auth.js was the first alternative, but its stewardship moved to the Better Auth team and Better Auth is recommended for new projects; Clerk is hosted-only; rolling our own auth is a security liability.

### Consequences

* Good: everything runs locally; data and sessions in our Postgres; Google sign-in can be added later in one file.
* Good: no email service to configure, rate-limit, or keep free.
* Bad: the admin is a manual step for resets (acceptable at 5 users); links are bearer secrets, so they are single-use and short-lived and shown once.
* Bad: Better Auth is younger than Auth.js; pin versions, read release notes, and keep it isolated behind our guard.
* Follow-up (done at M1): verified against Better Auth 1.7.30; see "Implementation notes (M1)". The decision stands.

### Confirmation

Auth tests (setup lock, invite single-use/expiry, deactivated user rejected) and the authorisation matrix.

## More Information

Sources checked 2026-12-09: Better Auth announcement "Auth.js is now part of Better Auth". Revisit if email delivery becomes available (then add email links as a convenience, not a requirement).

## Implementation notes (M1, verified 2026-12-09 against Better Auth 1.7.30)

The decision stands. Details that differ from the design-time sketch:

* **No HTTP auth surface.** The library's catch-all route is *not* mounted. Sign-in and sign-out are Server Actions that call `auth.api.*` (the `nextCookies` plugin sets the session cookie). Library sign-up is disabled (`disableSignUp`) as a second line of defence.
* **Accounts are written by us.** `src/lib/auth/accounts.ts` inserts the `user` row and the `credential` account row (password hashed with the library's own `hashPassword`, scrypt) inside our transaction. That makes setup (user + band + admin) and invitation redemption atomic, and Better Auth's sign-in accepts the result (covered by `create-auth.test.ts`). Only `accounts.ts`, the auth schema and the Better Auth wiring touch the auth tables.
* **Throttling is ours.** The library's rate limiter only applies to its HTTP handler, which is not mounted. Sign-in (5 attempts / 15 min per account + client) and link redemption (20 / 15 min per client) use the `rate_limits` table with an atomic upsert (`src/lib/rate-limit`). Keys are hashed. Sign-in answers for unknown, deactivated and wrong-password cases are identical, including timing (a dummy hash is computed).
* **Guards live in the members feature** (`features/members/session.ts`: `requireMember`, `requireAdmin`), not in `lib/auth`, because they need the membership table; `lib` may not import features (ADR-0007). The pure rule is `lib/authz.ts`.
* **Two layers of gating.** `src/proxy.ts` (Next.js 16 "proxy", formerly middleware) redirects cookie-less requests to `/login?next=…` as an optimistic check; the real check is in the `(app)` layout, every page guard and every service (session → active membership → role), against the database on every request. The session cookie cache is off so deactivation is immediate.
* **Telemetry** is disabled explicitly (`telemetry: { enabled: false }`); it is off by default anyway.
* **Reset and deactivation end sessions** (all sessions deleted); changing your own password ends the other sessions.
* `BETTER_AUTH_SECRET` (32+ characters) is required in production; development uses a fixed dev-only value.
