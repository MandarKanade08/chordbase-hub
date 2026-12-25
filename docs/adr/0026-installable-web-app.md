---
status: accepted
date: 2026-12-25
decision-makers: project owner
---

# Installable web app: a manifest and our own icons, no service worker yet

## Context and Problem Statement

Members use the site on their phones during a jam. The member guide told them to choose *Add to Home screen*, but the site had no manifest and no icon, so a phone kept it as a bookmark with a letter or a screenshot for an icon and opened it inside the browser, bars included. [FR-15](../spec/01-functional-requirements.md#fr-15-installable-app-and-offline--install-built-offline-p2) asks for an installable app and, later, an offline setlist. The owner asked for the first part now.

## Decision Drivers

* Free hosting, no always-on component, nothing to maintain ([ADR-0010](0010-free-tier-hosting.md))
* No third-party requests, nothing loaded from elsewhere (NFR-13)
* No new dependency ([ADR-0018](0018-dependency-supply-chain-policy.md))
* Band data stays behind sign-in

## Considered Options

* A manifest and static icons; no service worker
* A manifest, icons and a service worker that caches pages for offline use
* A PWA plugin that generates all of it
* Icons generated on request by the framework's image route

## Decision Outcome

Chosen option: "A manifest and static icons; no service worker", because it gives members the icon and the full-screen app today at no running cost and no risk, and leaves offline use as its own decision.

* **Manifest** in `src/app/manifest.ts`, served as `/manifest.webmanifest`: the product's name and description, `start_url` `/home`, `display` `standalone`, colours, three icon entries. It holds no band data and is readable without a session, as it must be for a phone to install the app from the sign-in page.
* **Icons** are four PNG files in `public/` (32, 180, 192 and 512 px): the guitar of the built-in profile pictures, white on the app's ink colour, with enough margin to be cropped to a circle. They are drawn by `scripts/make-icons.ts` with Node's own zlib and committed, so neither a build nor a request ever runs image code.
* **No service worker.** The installed app needs a connection exactly as the site does. Nothing of a band's data is stored on a device by this change.
* **Signing in.** The start page still requires a session: a phone that is not signed in is sent to sign in and returns to Home. On iPhones an installed app keeps its own sign-in, separate from the browser's, so a member signs in once more after installing.

### Consequences

* Good, because the step the guide already described now does what it says.
* Good, because there is nothing new to run, cache, expire or debug: four files and one small route.
* Bad, because "installed" may suggest "works without a connection", which it does not yet. The guide says so.
* Neutral: when offline use is built, the service worker has to decide what of a band's private data may rest on a member's phone, how it is removed on sign-out, and how long each browser keeps it. That is a decision of its own and gets its own ADR.

### Confirmation

`src/app/manifest.test.ts` checks that every icon the manifest and the page name exists with the size stated, that the app opens on Home in standalone display, and that the manifest holds the product's own fields only.

## Pros and Cons of the Options

### With a service worker now

* Good, because the setlist would open without a connection.
* Bad, because it stores private data on devices and serves stale pages unless every case is handled; too much to add in the same step as an icon.

### A PWA plugin

* Good, because it is quick to switch on.
* Bad, because it is a build-time dependency that generates a service worker we would not have read, against ADR-0018.

### Icons generated on request

* Good, because there are no image files in the repository.
* Bad, because every icon request would run image code on the free tier, the routes have no file extension and would need exceptions in the sign-in gate, and the result is the same four pictures.

## More Information

Amends the "PWA later" note of [ADR-0013](0013-mobile-first-ui.md): the installable half is now built. Requirement: BR-15.1, BR-15.2.
