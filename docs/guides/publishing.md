# Publishing Guide: GitHub, CI/CD and Renovate

> **Status: written before the first publish (2026-12-13), after a full review of the code and of this guide.** The pipeline files were checked locally (formatting, YAML syntax, every command they run, the pinned action versions). They have not run on GitHub yet, and `renovate.json` has not been through Renovate's own validator; steps 2 and 4 say how to confirm both. GitHub, Vercel and Neon menu names can drift; the settings themselves are what matter.

**What you need:** a GitHub account, a Vercel account (Hobby) and a Neon account (Free); Git and Node.js 22 (22.13 or newer, not 23+) on the machine you publish from; a network that does not inspect HTTPS. Everything in this guide is free **for a public repository**: on a free GitHub account, branch rules and environment protection are not enforced on private repositories.

This takes the project from a folder on one machine to a public repository where every pull request is checked, dependency updates merge by themselves, and every green commit on `main` is deployed. Why it is built this way: [ADR-0019](../adr/0019-ci-cd-and-dependency-automation.md).

Time: about 45 minutes. Cost: $0.

The commands are written for PowerShell. Where one is different in the Mac terminal, the Mac form follows it, marked *Mac* (see the [development guide](development.md#prerequisites)); nothing here needs Docker.

## What is already in the folder

| File | Purpose |
|---|---|
| [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) | The pipeline: checks on every pull request, checks then deploy on `main` |
| [`renovate.json`](../../renovate.json) | Dependency update rules |
| [`vercel.json`](../../vercel.json) | Stops Vercel deploying on its own, so only the pipeline deploys |
| `.gitattributes` | Same line endings on Windows and on the Linux CI machines |
| [`.github/pull_request_template.md`](../../.github/pull_request_template.md), [`SECURITY.md`](../../SECURITY.md) | Checklist for pull requests; how to report a vulnerability |

Nothing here has been committed or sent anywhere. There is no `.git` folder yet.

## 1. Make the zip (this machine)

Zip only the source. `node_modules`, build output and above all `.data` (your local database and demo sign-ins) and any `.env` file must stay behind. From the project folder, in PowerShell:

```powershell
tar.exe -a -c -f ..\chordbase-hub.zip --exclude=node_modules --exclude=.next --exclude=coverage --exclude=.data --exclude=.vercel --exclude=.git --exclude=.sandbox-ui --exclude=tsconfig.tsbuildinfo --exclude=next-env.d.ts --exclude=.env --exclude=.env.local --exclude=".env.*local" .
```

*Mac* (when the project folder is on a Mac): the same command with `tar` for `tar.exe` and `../chordbase-hub.zip` for `..\chordbase-hub.zip`.

The result is `chordbase-hub.zip` next to the project folder, under 1 MB. If it is much larger, something was not excluded; do not use it.

## 2. Unpack and check (the other machine)

Unzip `chordbase-hub.zip` into an empty folder and open PowerShell there (on a Mac: `unzip chordbase-hub.zip -d chordbase-hub`, then `cd chordbase-hub` in Terminal). Check the tools:

```powershell
node --version
```

It must print `v22.13` or a later 22. Then:

```powershell
npm ci
```

```powershell
npm run verify
```

```powershell
npm audit signatures
```

All three must succeed before anything is published. `npm audit signatures` needs a network that does not inspect HTTPS; CI runs it again on GitHub either way.

Optional but worth two minutes, because a mistake in it would stop all dependency updates: check the Renovate configuration with Renovate's own validator (it downloads Renovate once and changes nothing in the folder):

```powershell
npx --yes --package renovate -- renovate-config-validator
```

If it names an option it does not know, remove that option from `renovate.json` before the first commit.

## 3. Choose a licence

The project has no `LICENSE` file ([open question Q-1](../spec/07-roadmap-and-traceability.md#open-questions-answered-by-adopting-the-defaults-2026-12-09)). Without one, a public repository is "all rights reserved": people can read the code but not legally use it. Pick one at <https://choosealicense.com>, save its text as `LICENSE` in the project root, and replace the *License* section of `README.md`. Every dependency's licence is compatible with MIT and Apache-2.0 (`npm run deps:check` enforces the allow-list).

## 4. Create the repository and push

Commits carry your name and email address publicly. To keep your address private, use the `noreply` address GitHub shows under **Settings → Emails**.

```powershell
git init -b main
```

```powershell
git config user.name "<your name>"
```

```powershell
git config user.email "<your GitHub noreply address>"
```

```powershell
git add .
```

Look at what is about to be published. This must print nothing (`.env.example` is left out of the check on purpose: it holds no values and belongs in the repository):

```powershell
git status --short | Select-String "\.env(?!\.example)|\.data/|node_modules/|\.next/"
```

*Mac:*

```bash
git status --short | grep -E "\.env|\.data/|node_modules/|\.next/" | grep -v "\.env\.example"
```

Before the commit, open `CHANGELOG.md` and rename the heading `## [Unreleased]` to `## [0.1.0] - <today's date>`, then add a new empty `## [Unreleased]` above it. This is the first release.

```powershell
git commit -m "feat: initial public version"
```

On GitHub create a **new, empty** repository (no README, no licence, no `.gitignore`: the project has its own). Then:

```powershell
git remote add origin https://github.com/<you>/chordbase-hub.git
```

```powershell
git push -u origin main
```

Git asks you to sign in to GitHub on the first push (a browser window opens). If you use a personal access token instead, it needs the **workflow** permission as well as repository access, because the push contains `.github/workflows/ci.yml`.

The push starts the first CI run (**Actions** tab). The `Deploy to production` job is skipped until step 7. Wait for **CI OK** to go green before continuing; step 5 needs that check to exist.

## 5. Repository settings

**Settings → General → Pull Requests**

- Allow **squash merging** only (untick merge commits and rebase merging).
- Tick **Allow auto-merge**. Renovate needs it.
- Tick **Automatically delete head branches**.

**Settings → Actions → General**

- Actions permissions: *Allow \<you\> and select non-\<you\> actions* → tick **Allow actions created by GitHub**. The pipeline uses nothing else.
- Workflow permissions: **Read repository contents and packages permissions**. Leave *Allow GitHub Actions to create and approve pull requests* unticked.

**Settings → Rules → Rulesets → New branch ruleset**

- Name `main`, enforcement **Active**, target **Default branch**, bypass list empty.
- Tick: **Restrict deletions**, **Block force pushes**, **Require linear history**.
- Tick **Require a pull request before merging**, required approvals **0**. (You are the only maintainer, and Renovate cannot merge by itself if an approval is required. CI is the gate.)
- Tick **Require status checks to pass**, add the check **CI OK**, and tick **Require branches to be up to date before merging**.

On a free GitHub account, rulesets are enforced on **public** repositories only. In a private repository Renovate still waits for green checks before merging, but nothing stops a direct push to `main`.

**Settings → Advanced Security** (free on public repositories)

- **Dependabot alerts**: on. Renovate reads them to raise security fixes at once.
- **Dependabot security updates** and **version updates**: off. Renovate does this; two bots would duplicate each other.
- **Secret scanning** and **Push protection**: on.
- **Private vulnerability reporting**: on ([`SECURITY.md`](../../SECURITY.md) points reporters to it).
- Optional: **Code scanning → Default setup** (CodeQL).

## 6. Database and Vercel project

1. **Neon:** create the project and copy two connection strings from its **Connect** dialog: the **pooled** one for the app (its host name contains `-pooler`) and the **direct** one for migrations (the same without `-pooler`). See [deployment guide §1](deployment.md#1-create-the-database-neon).
2. **Vercel project**, created from the command line so that it is not tied to Vercel's own Git deployments:

   ```powershell
   npx vercel@69.1.0 login
   ```

   ```powershell
   npx vercel@69.1.0 link
   ```

   Answer *no* to linking an existing project and accept the defaults. If it offers to connect the GitHub repository, answer *no*: the pipeline deploys, not Vercel's Git integration. This writes `.vercel/project.json` (git-ignored) holding `orgId` and `projectId`:

   ```powershell
   Get-Content .vercel\project.json
   ```

   *Mac:* `cat .vercel/project.json`.

3. **Vercel → Project → Settings → Environment Variables (Production):** add the variables from the table in [deployment guide §2](deployment.md#2-create-the-app-vercel). Four are required, and the app refuses to start or to be set up without them: `DATABASE_URL` (the **pooled** string), `BETTER_AUTH_SECRET`, `APP_URL` and `SETUP_TOKEN`. `APP_URL` is the production address shown under **Settings → Domains**, for example `https://chordbase-hub.vercel.app` (Vercel adds a suffix if the name is taken: copy what it shows). To make the two random values in PowerShell, run this twice:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

   Keep the `SETUP_TOKEN` value at hand: you type it once on the setup page in step 8.
4. **Vercel → Account Settings → Tokens:** create a token for the pipeline. Give it an expiry and note the date.

Vercel takes the Node.js version from `engines` in `package.json`, which allows Node 22 only (`>=22.13.0 <23`): production runs the same major version that CI tests. Moving to a newer Node is one pull request that changes `engines` and `.nvmrc` together.

## 7. Give the pipeline its settings and switch deployment on

**Settings → Environments → New environment** named exactly `production`. Under *Deployment branches and tags* choose **Selected branches and tags** and add `main`. Add these **environment secrets**:

| Secret | Value |
|---|---|
| `DATABASE_URL` | Neon **direct** connection string (used only to run migrations) |
| `VERCEL_TOKEN` | The token from step 6 |
| `VERCEL_ORG_ID` | `orgId` from `.vercel/project.json` |
| `VERCEL_PROJECT_ID` | `projectId` from `.vercel/project.json` |

**Settings → Secrets and variables → Actions → Variables → New repository variable** (repository level, not environment level):

| Variable | Value |
|---|---|
| `APP_URL` | The production address, the same value as in Vercel |
| `DEPLOY_ENABLED` | `true` |

Pull requests never see these secrets: they belong to the `production` environment, which only `main` can use.

If you would rather approve each deployment by hand, add yourself as a **required reviewer** on the environment. Dependency updates then still merge by themselves but wait for your click before going live.

## 8. First deployment

**Actions → CI → Run workflow** on `main`. The run repeats the checks, applies the migrations to Neon, deploys, and polls `https://<your-app>/api/health` until it reports the database up.

Then create the band: open `https://<your-app>/setup`, enter the `SETUP_TOKEN` and choose the band's name and your admin account ([deployment guide §4](deployment.md#4-deploy-and-create-the-band)). If the page says *Setup is locked*, `SETUP_TOKEN` is missing in Vercel: add it and run the workflow again. Afterwards, **Settings → Starter songbook** fills the Songbook in one step if you want it. For your bandmates, the member guide is on the site at `https://<your-app>/help` (no sign-in needed): send them that address together with their invite link.

## 9. Renovate

1. Install the **Renovate** GitHub App (<https://github.com/apps/renovate>) on **this repository only**. Issues must be enabled on the repository (they are by default).
2. Because `renovate.json` already exists, Renovate starts working without its usual onboarding pull request. If it opens one named *Configure Renovate* anyway, merge it.
3. Within about an hour it opens an issue called **Dependency Dashboard**. That issue is the control panel: every pending update, what is waiting and why.
4. If the configuration has a mistake, Renovate opens an issue named *Action Required: Fix Renovate Configuration* that says what is wrong (the validator in step 2 finds the same beforehand).

What to expect, once a week (early Monday, UTC):

| Update | What happens |
|---|---|
| Minor or patch of a package at 1.0 or above | Pull request → CI OK → merged → deployed, with no action from you |
| Patch of a 0.x package | The same |
| Minor of a 0.x package, any major version | Pull request waits for you |
| `better-auth` | Pull request waits for you (read its release notes for database changes) |
| Lock file maintenance (first of the month) | Pull request waits for you |
| Security fix | Raised as soon as it exists, not on the weekly schedule |

Every npm release is held for seven days before it is proposed. The first pull requests will be *Pin dependencies* (exact versions for dev tools); they merge by themselves.

## 10. Working day to day (trunk-based)

`main` is always deployable and is the only long-lived branch.

```powershell
git switch -c feat/short-description
```

Make the change, run `npm run verify`, commit ([Conventional Commits](https://www.conventionalcommits.org/)), then:

```powershell
git push -u origin feat/short-description
```

Open a pull request, wait for **CI OK**, squash-merge. The merge deploys. Keep branches short-lived (a day or two); split large work into several small pull requests.

A change that needs a migration: the migration must also work with the release that is live right now, because it is applied a moment before the new release goes out. Add the column first; remove the old one in a later release.

## 11. When something goes wrong

| Symptom | Cause and fix |
|---|---|
| `Dependency audit` fails on every pull request | A new high or critical advisory in a production dependency. Merge Renovate's security pull request (it is the one that passes). If no fix exists, see [ADR-0018](../adr/0018-dependency-supply-chain-policy.md) point 5 |
| `Check lockfile policy` fails on a Renovate pull request | The update brings an install script, a licence outside the allow-list or a deprecated package. Decide deliberately; if acceptable, edit the allow-list in `scripts/check-deps.mjs` in that pull request |
| `Deploy to production` fails at *Check the deployment settings* | A secret or variable from step 7 is missing; the log names it |
| `Deploy to production` fails at *Apply database migrations* | Nothing was deployed; the live release is untouched. Fix the migration in a new pull request |
| `Deploy to production` fails at *Check the live site* | The new release is live but unhealthy. **Vercel → Deployments →** previous deployment **→ Instant Rollback** (the Hobby plan can go back one deployment). Then fix or revert with a pull request. **After a rollback Vercel stops putting new deployments on the production address by itself:** once the fixed deployment exists, open it in Vercel and choose **Promote to Production**, or the site keeps serving the old release while the pipeline reports success. A rollback does not undo a database migration; that is why every migration must also work with the release before it |
| Renovate pull requests stay open although CI is green | *Allow auto-merge* is off, the ruleset requires an approval, or **CI OK** is not the required check (step 5) |
| A deployment is needed without a code change | **Actions → CI → Run workflow** on `main` |
| Everything must stop deploying now | Set the repository variable `DEPLOY_ENABLED` to `false` |

## 12. Credentials to look after

| Credential | Where | Rotate |
|---|---|---|
| `VERCEL_TOKEN` | GitHub environment `production` | Before its expiry: new token in Vercel, replace the secret, delete the old token |
| `DATABASE_URL` (direct) | GitHub environment `production` | With the Neon password: reset it in Neon, update GitHub **and** the pooled string in Vercel, then redeploy |
| `SETUP_TOKEN` | Vercel only | Needed once, at setup. Afterwards it can stay; it does nothing once an account exists |
| `BETTER_AUTH_SECRET` | Vercel only | See [deployment guide](deployment.md#rotating-secrets--removing-a-member) |

## 13. Limits of the free plans

| Service | What to know |
|---|---|
| GitHub Free | Actions minutes are unlimited for public repositories. Rulesets and required reviewers on environments are enforced on public repositories only |
| Vercel Hobby | Personal, non-commercial use. One owner: the pipeline deploys with your token, so deployments do not depend on who wrote a commit. Rollback goes back one deployment |
| Neon Free | About 0.5 GB of storage per project and a monthly compute allowance; the database sleeps after a few idle minutes and wakes on the next request (the first page is then slow). Check Neon's current plan page: these numbers change |

This app's data is small (text only), so the storage limit is far away. The export under **Settings** is the backup that does not depend on any of these services.

Optional: a status badge for the README, once the repository exists:

```markdown
[![CI](https://github.com/<you>/chordbase-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/<you>/chordbase-hub/actions/workflows/ci.yml)
```
