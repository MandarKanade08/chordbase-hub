---
status: accepted
date: 2026-12-09
decision-makers: project owner
amends: ADR-0009
---

# MusicBrainz song search ships in the MVP

## Context and Problem Statement

[ADR-0009](0009-metadata-provider-interface.md) put MusicBrainz search in Phase 2. The owner decided (v0.3) that online search is a core part of adding songs and must be in Phase 1. How do we ship it without making the app depend on an external service, and without abusing a free community API?

## Decision Drivers

* Fast, low-typing way to add correct title/artist
* The core app must keep working when the service is slow, down, or switched off
* Respect MusicBrainz limits (about 1 request/second; meaningful `User-Agent` with contact information, otherwise requests may be blocked or throttled)
* Privacy: send nothing about members; no secrets/API keys needed
* Tests must not touch the network

## Considered Options

* Server-side MusicBrainz search behind the existing `SongMetadataProvider` interface, with cache, limits and fail-soft behaviour
* Browser calls MusicBrainz directly
* Wait for Phase 2 / use an AI provider instead

## Decision Outcome

Chosen: **server-side MusicBrainz via `SongMetadataProvider`, in the MVP (milestone M3).**

* **Server only.** Browsers cannot set the required `User-Agent`, and direct calls would bypass our limits and cache.
* **Protection for the free service and for us:** ≥ 1 s spacing per server instance; 10 searches/member/minute (DB counter); results cached 7 days in `metadata_cache`; 3 s timeout; one retry with backoff; 60 s circuit breaker.
* **Identification:** `User-Agent: ChordBaseHub/<version> (<contact>)`, with `<contact>` from `MUSICBRAINZ_CONTACT`, a value the owner chooses (project URL or address) — not hard-coded and not derived from member data.
* **Candidates only.** Results are proposals; the user confirms before anything is saved. We keep `external_source`/`external_id` as an informational reference, never as identity (the duplicate guard still uses normalised title/artist).
* **Fail soft.** Any failure returns `unavailable`; the manual path is always there. `MUSIC_SEARCH_PROVIDER=none` turns it off.
* **Tests.** Fixtures + fake provider; one manual live check per release.
* The Phase 3 AI provider implements the same interface.

### Consequences

* Good: faster, cleaner song entry from day one; interface and limits already in place for later providers.
* Bad: the app now has one outbound dependency (NFR-21 covers resilience); MusicBrainz data is noisy for covers/live versions (mitigated by collapsing duplicates and showing 8 results) and has no chords (links stay user-pasted).
* Bad: the endpoint/response details must be confirmed against the live API at M3 — the spec states the behaviour (FR-14), not the exact query syntax; hand-built fixtures are replaced by recorded ones after the owner-approved live call (roadmap Q-5).
* Neutral: MusicBrainz data is for non-commercial use as a free service; if the app ever becomes commercial, review its terms.

### Confirmation

AC-14.1…14.6 and NFR-21 tests; e2e run with the provider forced to fail.

## More Information

MusicBrainz rate-limiting page (checked 2026-12-09, via search summaries): average of about 1 request/second, identifying User-Agent with contact information recommended. Re-read it at M3.

## Implementation notes (M3)

* **Layout.** Provider contract in `src/lib/metadata/types.ts` (candidates carry `year` and `genre` too); MusicBrainz adapter in `musicbrainz.ts`; spacing and circuit breaker in `resilience.ts`; one provider instance per contact value, so spacing and breaker are shared by all requests of a server instance (`resolve.ts`). The service (cache, per-member limit, Songbook matching) is `src/features/songs/online-search.ts`.
* **Contact.** `<contact>` must be a web address (http/https) or an email address, with no parentheses or control characters (it goes into a header) and not a placeholder. Source order: `MUSICBRAINZ_CONTACT` if it is a real value, else the admin-entered setting `musicbrainz.contact` in `app_settings`. With neither, online search is **off** and the UI says so (BR-14.10). This replaces "env only" from the first version of this ADR so a deployment can be set up from the browser.
* **Query.** Every typed word must appear in the title or the artist: `(recording:w OR artist:w) AND …`, Lucene special characters stripped, at most 6 words, 25 recordings requested, collapsed to at most 8 candidates.
* **Resilience.** 3 s timeout; one retry after 1 s on 429, 503, timeout or network error; breaker opens after 2 failed searches in a row for 60 s; per-member limit counted in `rate_limits`; cache in `metadata_cache` (7 days, keyed by normalised query, shared across bands; the "In Songbook" label is computed per band on every read).
* **Mirror.** Optional `MUSICBRAINZ_BASE_URL` points at a MusicBrainz mirror (also used to test against a local stand-in).
* **Still to do before relying on it:** the response shape and query syntax come from the public documentation and hand-built fixtures; no live call has been made (Q-5 default). Run one supervised check and replace the fixtures with a recorded response.

**Implementation notes (2026-12-25).** A failed search now carries the kind of failure (timeout, certificate not trusted, address not found, no connection, HTTP status, unreadable answer, paused by the breaker) so the add-song screen can say why (BR-14.8); `src/lib/metadata/failure.ts` turns an error into that kind and never passes on an error's own text. The adapter also reads a recording's `length` (milliseconds) into `durationSeconds` to prefill a song's length (BR-03.13). The `length` field is written from knowledge of MusicBrainz's public web service, without a new lookup for this change, and like the rest of the response shape it has not been seen in a live answer; it is optional, so a different shape only means that no length is offered. Both belong to the supervised live check still to be done.
