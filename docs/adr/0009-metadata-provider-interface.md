---
status: accepted
date: 2026-12-09
decision-makers: project owner
amended-by: ADR-0017
---

# Pluggable song-metadata provider interface

> **Amended (v0.3):** MusicBrainz now ships in **Phase 1 / MVP (M3)**, not Phase 2 — see [ADR-0017](0017-musicbrainz-search-in-mvp.md) for the limits, caching, User-Agent and fail-soft rules. The interface and the "candidates are proposals" rule below are unchanged.

## Context and Problem Statement

Members want to find a song and prefill title/artist instead of typing (FR-14). An AI provider was suggested for song identification. Core functionality must not depend on any external service (G-2, NFR-13).

## Decision Drivers

* Core app works with zero external calls
* Free, keyless provider for a first implementation
* Ability to add AI later without refactoring
* Results must never silently write data

## Considered Options

* `SongMetadataProvider` interface; MusicBrainz first, AI later
* Hard-wire an AI provider now
* No external search; manual entry only

## Decision Outcome

Chosen: **interface + MusicBrainz first (Phase 2), AI later (Phase 3).**

```ts
interface SongMetadataProvider {
  id: string;
  search(query: string, opts: { limit: number; signal: AbortSignal }): Promise<SongCandidate[]>;
}
type SongCandidate = { title: string; artist?: string; sourceId: string; sourceLabel: string; extra?: Record<string, string> };
```

Rules: results are *candidates*; the user selects and confirms before anything is saved; internal Songbook is searched first; provider calls have a 3 s timeout and failure degrades to manual add; MusicBrainz usage honours ≤ 1 request/second and sends a generic User-Agent without personal information; the provider is selected by config, so a Gemini/other AI provider can implement the same interface.

> **Implemented (M3):** the candidate type also carries optional `year` and `genre`, and the label moved to the provider (`label`); see the ADR-0017 implementation notes.

### Consequences

* Good: no dependency for MVP; clean extension point; privacy preserved.
* Bad: MusicBrainz data lacks chords and is noisy for covers; chord links stay user-supplied (no scraping).

### Confirmation

Interface contract tests with a fake provider; the add-song flow test passes with the provider disabled.
