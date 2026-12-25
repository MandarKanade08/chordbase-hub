---
status: accepted
date: 2026-12-13
decision-makers: project owner
---

# Chord sheets inside the app: plain text, own renderer, no library

## Context and Problem Statement

Until now a song could only **link** to its chords ([ADR-0009](0009-metadata-provider-interface.md): chord links are user-supplied; nothing is scraped). That does not work for the band's medleys: their chords exist only in the band's own documents, which the band does not want to link. The owner asked for a simple editor and a viewer that scrolls by itself while playing, discussed the approach first, and chose to build the first of three stages with everything kept local and only open-source, safe-to-use components.

## Decision Drivers

* The band pastes what it already has (chords above words, or chord progressions per section) without learning a notation
* Playable from a phone on a music stand: large text, hands-free scrolling
* Nothing private may end up in the public project
* No new dependency unless it clearly earns its place ([ADR-0018](0018-dependency-supply-chain-policy.md))
* Room to grow into transposing and setlist play without redoing the storage

## Considered Options

* Plain text with a few line rules, rendered by our own small parser
* ChordPro as the required format, with a ChordPro library
* A rich-text (WYSIWYG) editor component
* Upload the band's documents (Word, PDF) and show them

## Decision Outcome

Chosen option: "Plain text with a few line rules", because it is the only option that accepts the band's existing material unchanged, needs no dependency, and cannot carry active content.

* **Storage:** table `song_sheets`, one row per song, with the text and four optional details (key, capo, tempo, note). A separate table keeps the text out of every list query.
* **Rules** (`src/lib/music/sheet.ts`, pure functions): `# ` starts a heading (a part of a medley); `[Chorus]` or a section word labels a section; a line made only of chords is shown stronger; everything else is words. Unknown input is simply text. Fixed-width, unwrapped, so chords above words keep their place.
* **Editor:** a text box with a live preview that uses the same renderer as the play view.
* **Play view:** a page outside the app frame. The auto-scroll keeps an exact target position and puts the page there every animation frame (`src/lib/music/autoscroll.ts`); moving a whole pixel at a time was measured to fall 20 % behind on a display scaled 1.25 times. The screen is kept awake with the browser's Wake Lock API where available. Speed and text size live in the browser's local storage.
* **No library was added.** Parser, renderer, scroll and editor are about 500 lines of our own code on top of React and standard browser APIs (`requestAnimationFrame`, `localStorage`, Wake Lock). There is nothing new to vet, update or audit.
* **Safety:** the text is only ever rendered as text (React escapes it; no `dangerouslySetInnerHTML`), length is limited in the validation and in the database, and reading and saving go through the same membership and band checks as every other operation.
* **Privacy:** sheets live only in the band's database and in its export. They are never part of the starter songbook or any project file. The app does not fetch chords or lyrics from anywhere, so ADR-0009 stands unchanged.

### Consequences

* Good, because a medley is one sheet with a heading per part, typed once and readable by everyone.
* Good, because the same parsed lines can later be transposed (stage 2) without changing what is stored.
* Bad, because chords-above-words needs fixed-width text: a long line scrolls sideways on a narrow phone. ChordPro input (stage 2) removes that for those who want it.
* Bad, because there is one sheet per song and the last save wins; two people editing at once can overwrite each other. Acceptable for a band of this size; the view shows who saved last.
* Neutral: sheets may contain lyrics, which are the rights holders' text. The band keeps them for its own use, privately; the export file must be treated accordingly.

### Confirmation

* `src/lib/music/sheet.test.ts` (line rules), `src/lib/music/autoscroll.test.ts` (speed is exact at 5 to 144 frames a second and on scaled displays; follows a hand scroll; no jump after a pause).
* `src/features/songs/sheet.test.ts` (save, replace, remove, limits, bands kept apart, database constraints), `src/test/authz.matrix.test.ts` (both operations refused for non-members).
* `src/features/songs/starter-songbook.test.ts` keeps private material out of the public list.

## Pros and Cons of the Options

### ChordPro with a library

* Good, because it is a standard and wraps well on phones.
* Bad, because the band would have to convert everything it has, and a parser library is a new dependency to vet for what the first stage does not need. Accepting ChordPro as an additional input stays possible.

### Rich-text editor component

* Good, because bold, colours and tables are possible.
* Bad, because it is a large dependency, stores markup that must be sanitised forever, and works poorly on phones.

### Upload documents

* Good, because nothing has to be retyped.
* Bad, because the free hosting has no file storage, Word and PDF cannot be scrolled or transposed, and uploaded files are a security surface of their own.

## More Information

Requirement: [FR-18](../spec/01-functional-requirements.md#fr-18-chord-sheets--mvp-stage-1). Stages 2 and 3 are listed there. Revisit the "no library" choice only if ChordPro input turns out to need more than a small parser.

**Amended by [ADR-0025](0025-wrapped-sheets-and-chordpro.md) (2026-12-25):** lines can wrap with each chord kept over its place, and ChordPro is read by the same parser, still without a library. The storage, safety and privacy decisions above are unchanged.
