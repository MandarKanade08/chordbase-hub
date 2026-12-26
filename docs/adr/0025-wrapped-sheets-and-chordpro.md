---
status: accepted
date: 2026-12-25
decision-makers: project owner
amended-by: ADR-0028
---

# Chord sheets that fit a phone: chords attached to words when shown, ChordPro read by our own parser

## Context and Problem Statement

[ADR-0022](0022-in-app-chord-sheets.md) stores a chord sheet as the plain text the band typed and shows it in fixed-width type without wrapping, because chords typed above words must stay above them. It named the cost: a long line scrolls sideways on a narrow phone, which nobody can do with both hands on an instrument, least of all while the page scrolls by itself. It also left ChordPro, the format other chord apps and sites exchange, for a later stage. The owner asked for both ([FR-18](../spec/01-functional-requirements.md#fr-18-chord-sheets--mvp-stage-1): BR-18.11, BR-18.13) on a site that is in use, so nothing a band has already typed may change or read differently.

## Decision Drivers

* Sheets the band already has keep working, unchanged in the database and unchanged on screen until a member chooses otherwise
* A chord must stay over the syllable it is played on when a line breaks
* No new dependency unless it clearly earns its place ([ADR-0018](0018-dependency-supply-chain-policy.md))
* Text is only ever shown as text ([ADR-0022](0022-in-app-chord-sheets.md), safety)

## Considered Options

* Pair chords with words when the sheet is shown; read ChordPro in the existing parser
* Convert every stored sheet to ChordPro once, and render only ChordPro
* Add a ChordPro library for parsing and rendering
* Keep the layout and only shrink the text to fit the screen

## Decision Outcome

Chosen option: "Pair chords with words when the sheet is shown; read ChordPro in the existing parser", because it changes no stored sheet, needs no library, and gives one way of drawing a line of words with chords, whichever way it was written.

* **One more kind of line.** `parseSheet` gains `lyrics`: words cut where their chords fall, grouped so that a word, with the chords inside it, is one piece that never breaks. It is drawn as small stacks (chord above, words below) that flow like words.
* **Wrapping is a view, not a format.** `pairLines` turns a line of chords directly above a line of words into a `lyrics` line, by the column each chord was typed in. It runs only when the member has *Wrap lines* on, after transposing, and returns new lines: the stored text and the parsed lines are never altered. Tablature and bar grids are recognised and left as typed. Columns are counted in visible characters, so a letter with its marks (an accent, a Devanagari vowel sign) is one place and is never cut.
* **A wide chord takes words along.** Where a chord is wider than the word under it, the following words join its piece until it fits. Words typed under chords then keep their spacing exactly; only a ChordPro line with chords closer together than their names are long is spread out, which is what every ChordPro renderer does.
* **ChordPro is read, not required.** A line with a chord in square brackets inside words becomes a `lyrics` line at once; brackets holding anything else stay words. A short, fixed list of directives is understood: title, subtitle and artist, comments, section starts as labels; section ends and directives about the song or the printed page show nothing. Braces that are not on the list stay visible as typed, and so does a directive that needs a value and has none (`{C}` is a chord in braces to a member, an empty comment to ChordPro), so nothing a member wrote can disappear because it happened to be in braces. A directive line is taken apart by hand, not with a pattern: the pattern first written for it took minutes on one long crafted line, which an independent review found before release.
* **The default follows the screen.** Until a member chooses, lines wrap on screens narrower than 640 px and stay as typed on wider ones. The choice is kept on the device, like the text size.
* **No library.** The additions are about 250 lines in `src/lib/music/sheet.ts` and one small component, on the same terms as the rest of the parser: pure functions, linear on hostile input, covered by tests.

### Consequences

* Good, because a sheet typed last week wraps on a phone today without anyone editing it, and still looks as typed where the member prefers that.
* Good, because a sheet copied from another chord app can be pasted as it is, and transposing works for it.
* Bad, because pairing goes by columns: a sheet typed in a proportional font, with chords only roughly above their words, wraps with chords roughly placed. The switch is one tap away.
* Bad, because phones show sheets differently from the day this ships (wrapped) without anyone having chosen it. It is the purpose of the change, and it loses no information: every character and every chord is still there, in order.
* Neutral: ChordPro's `#` comment lines are not honoured, because `# Name` is this app's heading for a part of a medley and bands already use it.

### Confirmation

* `src/lib/music/sheet.test.ts`: the kinds of line for ChordPro input and for the sheets bands already have; `attachChords` and `pairLines` cut where expected, lose no character, never start a piece with a combining mark, leave tablature alone and do not modify their input; hostile input (thousands of brackets or braces, and a directive line with a run of 20,000 spaces followed by a character) is handled in linear time.
* `src/lib/music/transpose.test.ts`: chords attached to words move, words and bar marks do not.
* `src/test/song-sheets.test.ts` and the browser check of a release cover the play view.

## Pros and Cons of the Options

### Convert every stored sheet to ChordPro

* Good, because there is one format afterwards.
* Bad, because it rewrites every band's text in a migration that cannot be undone exactly, and a member opening the editor finds a notation they never typed.

### A ChordPro library

* Good, because it knows the whole format, including chord diagrams and grids.
* Bad, because it is a dependency to vet and update for a handful of line rules, and it renders to HTML strings or its own markup, where this app shows text as text only.

### Shrink the text to fit

* Good, because nothing about the layout changes.
* Bad, because a sheet with 70-character lines would be shown at 8 px on a phone: readable by nobody on a music stand.

## More Information

Amends [ADR-0022](0022-in-app-chord-sheets.md), whose storage, safety and privacy decisions stand unchanged. Fitting the scroll to the song's length (BR-18.12) is arithmetic in `src/lib/music/autoscroll.ts` and needed no decision of its own. Revisit the "no library" choice only if bands ask for chord diagrams.
