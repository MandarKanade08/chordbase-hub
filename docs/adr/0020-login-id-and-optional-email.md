---
status: accepted
date: 2026-12-13
decision-makers: project owner
---

# Sign in with a login ID; email becomes optional

## Context and Problem Statement

Members signed in with email and password ([ADR-0004](0004-authentication.md)). The owner wants people to sign in with a short login ID such as `john.doe`, and wants the email to be optional: the app never sends mail, so an address is only one more thing to type. Google sign-in is planned for later and will need emails again. The owner asked for the feasibility to be checked before anything changed.

## Decision Drivers

* A login ID must work for everyone; an email must keep working for those who have one
* Stay inside what the auth library (Better Auth) supports, so its updates do not break sign-in
* No way to tell from a failed sign-in whether an account exists (AC-01.3); one attempt limit per account
* Existing members must not be locked out
* Leave the door open for Google sign-in

## Considered Options

* A. Login ID resolved by our own code; the library still signs in by email; members without an email get an internal placeholder address
* B. The library's `username` plugin, with a nullable email column
* C. Keep email mandatory and add the login ID as a second way in

## Decision Outcome

Chosen option: "A", because it is the only one that makes the email optional without stepping outside the library's contract.

**Feasibility findings (checked against Better Auth 1.7.30).**

* The library's `user.email` is required and unique, and its own sign-in works by email. Its Drizzle adapter also checks the shape of its tables at start-up: a mandatory column it does not know is refused ("Drizzle schema mismatch"). This ruled out simply adding a column, and it is why option B (a nullable email, which the library's types do not allow) was not taken.
* The email is used for nothing else in this app: no mail is sent, password resets are admin-issued links. So making it optional loses no function.
* Sign-up through the library is disabled; our own code creates every account. So we control what is stored.

**What was built.**

* `user.username` holds the login ID: not null, unique, lower case, 3–30 characters of `a-z 0-9 . _ -`, starting and ending with a letter or digit (a CHECK constraint mirrors the rule). It is declared to the library through `user.additionalFields`, the supported way to add a column to its table. The name matches the library's own username plugin, so that plugin can be adopted later without a migration.
* A login ID can never contain "@". The sign-in form has one field; text with an "@" is looked up as an email, anything else as a login ID. Our service finds the account, applies the attempt limit **per account** (so the two spellings share one counter) and only then hands the library the account's stored address plus the password.
* A member without an email is stored with `<user id>@no-email.invalid`. `.invalid` is a reserved top-level domain: no mail can ever reach it. The placeholder is confined to `src/lib/auth`: every function that returns a user gives `email: null`, the placeholder is not accepted as an email on any form, and it cannot be used to sign in.
* Existing members received a login ID from the part of their email before the "@" (migration `0005`; a number is appended on a collision; a part too short to be an ID becomes `member`). They can change it on their profile.
* Export format version 2 carries `loginId` and a nullable `email`; restore still accepts version 1 and derives login IDs the same way.

### Consequences

* Good, because members sign in with something short, and an email is no longer required to join.
* Good, because nothing in the library is bypassed: it still verifies the password, creates the session and owns its tables.
* Good, because a failed attempt looks the same for an unknown login ID, an unknown email and a wrong password.
* Bad, because the database holds placeholder addresses. One module hides them; a test asserts they never appear in the member list or the export.
* Bad, because a member who forgets a login ID and has no email must ask an admin (the Members page shows login IDs to admins, and the reset page shows it to the member).
* Neutral: **Google sign-in later.** Google identifies a person by a verified email, and the library links a Google account to an existing account by that email. Members who want it will have to add their real email first; for them the email becomes mandatory, as the owner intends. No data model change is needed for that.

### Confirmation

* `src/lib/auth/create-auth.test.ts`: an account without an email signs in through the real library; the placeholder is never returned and never accepted.
* `src/features/members/service.test.ts`: login ID and email of one member share the attempt counter; duplicates are refused; the member list and export contain no placeholder.
* `src/db/migrations.test.ts`: migration `0005` on a database with existing users gives exactly the IDs the application rule gives.

## Pros and Cons of the Options

### B. The library's username plugin with a nullable email

* Good, because sign-in by username is a library feature.
* Bad, because the library requires an email; a null there contradicts its types and its schema check, and any later library code that assumes an email could fail for those members.

### C. Email stays mandatory

* Good, because nothing about storage changes.
* Bad, because it does not do what was asked: joining would still need an address the app never uses.

## More Information

Amends [ADR-0004](0004-authentication.md) (email + password). Requirement: BR-01.8. Revisit when Google sign-in is added, or if the library gains first-class support for accounts without an email (then the placeholder can be migrated away).
