# Deployment Guide (free tier)

> **Status (2026-12-13):** environment variables, setup, migrations, backup and restore are checked against the code and its tests. The app has not yet been deployed to Vercel and Neon, so menu names there are from their documentation, not from a run. Nothing deploys until the owner has published the repository and switched deployment on ([publishing guide](publishing.md)).

Target: **Vercel Hobby** (app) + **Neon Free** (Postgres). Cost: $0. Time: ~20 minutes. Terms: Vercel Hobby is for non-commercial personal use ([NFR-20](../spec/02-non-functional-requirements.md)).

## Prerequisites

- A GitHub account and this repository uploaded by you: follow the [publishing guide](publishing.md) first. It sets up the pipeline that deploys; this guide covers the database, the environment variables and running the app.
- Free accounts on Vercel and Neon (sign in with GitHub is fine).
- Node.js 22 and npm on your machine, only for the commands in this guide that you choose to run by hand (restore, a manual migration). The pipeline needs nothing installed locally.

## 1. Create the database (Neon)

1. Create a Neon project (any region near the band).
2. Copy the **pooled** connection string. This is the `DATABASE_URL` of the app. Keep it secret.
3. Copy the **direct** connection string too: the pipeline uses it to run migrations ([publishing guide §7](publishing.md#7-give-the-pipeline-its-settings-and-switch-deployment-on)).

## 2. Create the app (Vercel)

1. Create the Vercel project from the command line ([publishing guide §6](publishing.md#6-database-and-vercel-project)). Vercel's own Git deployments are switched off in `vercel.json`; the GitHub pipeline deploys instead ([ADR-0019](../adr/0019-ci-cd-and-dependency-automation.md)).
2. Add environment variables (Production):

| Variable | Value | Notes |
|---|---|---|
| `DATABASE_URL` | Neon **pooled** connection string (host contains `-pooler`) | Secret. Required |
| `BETTER_AUTH_SECRET` | 32+ random characters (see the command below) | Secret; never reuse. Required: the app does not start without it |
| `APP_URL` | `https://<your-app>.vercel.app` | Required: the app does not start without it. Must match the public address exactly, without a trailing slash: invite and reset links are built from it, and secure cookies depend on it being `https`. After changing it, redeploy |
| `SETUP_TOKEN` | a random string (see the command below) | Required on a hosted deployment: `/setup` stays locked without it, so that nobody else can claim the band before you do. You type it once on the setup page |
| `MUSIC_SEARCH_PROVIDER` | `musicbrainz` (default) or `none` | `none` switches online song search off |
| `MUSICBRAINZ_CONTACT` | a web address or email address you choose (optional) | Sent in the MusicBrainz `User-Agent` as the service requests; never put member data here. If empty, an admin can enter it in the app under **Settings**; online search stays off until one exists. A value here wins over the saved one; placeholder values are ignored |
| `MUSICBRAINZ_BASE_URL` | URL (optional) | A MusicBrainz mirror; default `https://musicbrainz.org` |

See [`.env.example`](../../.env.example) for the authoritative list. A random value, in any terminal (run it once per secret):

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

## 3. Run the database migrations

Migrations are explicit (never automatic at request time). **With the pipeline switched on you do not run them yourself:** the deploy job applies them to the production database just before every deployment. To run them by hand (without the pipeline, or against another database), from your machine:

```powershell
$env:DATABASE_URL = "<your Neon connection string>"
npm ci
npm run db:migrate
```

*Mac:* the first line is `export DATABASE_URL="<your Neon connection string>"`.

Without the pipeline, run this again after each release that includes a new migration (the release notes in `CHANGELOG.md` say so).

When you are done, take the connection string out of the shell again, so that no later command in that window reaches production by accident:

```powershell
Remove-Item Env:DATABASE_URL
```

*Mac:*

```bash
unset DATABASE_URL
```

(`npm run db:seed`, the demo data for local use, refuses to run while `DATABASE_URL` is set for exactly this reason.)

## 4. Deploy and create the band

1. Trigger the deployment: **Actions → CI → Run workflow** on `main`, or merge a pull request ([publishing guide §8](publishing.md#8-first-deployment)).
2. Open `https://<your-app>.vercel.app/setup`, enter the `SETUP_TOKEN`, and create the band and the first admin account (name, login ID, password; the email is optional). `/setup` disappears (404) once a user exists.
3. Optional: **Settings → Starter songbook → Add the starter songs** fills the Songbook with the list that ships with the app. This is the easy way on a hosted deployment: no command line or database access is needed, and it can be pressed again after an update that extends the list (only new songs are added). The same thing from a machine that has the production `DATABASE_URL`: `npm run db:seed:songs`.
4. In **Members → Invite a member**, press **Create invite link** once per bandmate and send it via your usual chat. Links are single-use and expire in 7 days.

## 5. Verify

- `https://<your-app>.vercel.app/api/health` returns `{"status":"ok","db":"ok"}`.
- Sign in on a phone; open Songbook; add a song (try the online search; if it says "not set up", add a contact under Settings; if "unavailable", check outbound access).

## Expected behaviour on a free tier

- **Cold start:** after ~5 minutes idle, Neon suspends compute; the next request may take a few seconds. The UI shows a loading skeleton. Do not add keep-alive pings (wastes free compute hours).
- **Online song search:** goes through MusicBrainz (free, community-run). It is cached and rate-limited by the app; if it is unreachable the app still works and members add songs manually.
- **Limits:** Neon Free has a storage cap and monthly compute allowance; Vercel Hobby has usage limits. This app's expected footprint is far below them. Check the providers' current free-plan pages if anything stops working.

## Backup and restore

- **Backup:** Admin → Settings → *Export everything (JSON)* (and the CSV files). Do it monthly and before upgrades; store the file somewhere safe. The JSON holds the band's chord sheets, every member's personal playlists and the member list (names, login IDs, emails where given, profiles, roles) but never passwords, password hashes, sessions or invite/reset tokens, so treat it as personal data all the same.
- **Restore (disaster):** create a new Neon project. In PowerShell set `$env:DATABASE_URL` (on a Mac `export DATABASE_URL="…"`) to its **direct** connection string, run `npm run db:migrate`, then **do not open `/setup`**: load the file instead:

  ```powershell
  $env:RESTORE_ADMIN_PASSWORD = "a new password, at least 10 characters"
  npm run db:restore -- export.json
  ```

  *Mac:* the first line is `export RESTORE_ADMIN_PASSWORD="a new password, at least 10 characters"`.

  The script loads everything into the **empty** database in one transaction and keeps all ids, so history, votes and who-added-what survive. It refuses to run if the database already holds any user or band, refuses a file with an unknown `exportVersion` (it reads the current version 3 and the older versions 1 and 2; members of a version 1 file get login IDs from their emails), and changes nothing if anything fails. The first active admin of the export gets `RESTORE_ADMIN_PASSWORD` and signs in with the login ID the script prints; every other member has no password after a restore, so open **Members** and issue each person a password-reset link. The activity log and the MusicBrainz cache are not part of an export and start empty. There is no import in the app itself. Restore checks the file like any other input: links must be `http(s)`, keys and the time zone must be valid.

  Then point the app at the new database: put its **pooled** string into Vercel as `DATABASE_URL`, its **direct** string into the GitHub environment secret `DATABASE_URL`, run **Actions → CI → Run workflow**, and finish with `Remove-Item Env:DATABASE_URL` (on a Mac `unset DATABASE_URL`) in your shell.
- Neon's own point-in-time recovery window on the free plan is short; treat it as a bonus.

## Updating

1. Merge a pull request into `main` on GitHub. When the checks pass, the pipeline applies any new migration and then deploys (migrations are backwards compatible with the previous release by policy, so this order is safe).
2. Dependency updates arrive and merge the same way, by themselves ([publishing guide §9](publishing.md#9-renovate)).
3. Without the pipeline: deploy by your own means and, if the changelog mentions a migration, run `npm run db:migrate` against the production `DATABASE_URL` **before or immediately after** the deploy.

## Rotating secrets / removing a member

- Removing a member: Members → Deactivate (effective immediately).
- Suspected leaked invite/reset link: Members → Revoke. Suspected leaked `BETTER_AUTH_SECRET`: change it in Vercel and redeploy (all users sign in again).

## Moving elsewhere

The app is standard Next.js + Postgres:
- **Another Postgres host** (Supabase, Railway, local): change `DATABASE_URL`, run migrations.
- **Another Node host:** `npm ci`, `npm run build`, `npm run db:migrate`, `npm start`, with the same environment variables. No container file is provided yet.
- **Behind your own proxy:** sign-in attempts are limited per visitor address, taken from `x-real-ip` or `x-forwarded-for`. Make the proxy set those itself instead of passing a visitor's own header through. A second limit per account applies either way.

Nothing in the code is specific to Vercel or Neon; the only platform detail is that header.
