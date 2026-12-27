---
status: accepted
date: 2026-12-27
decision-makers: project owner
---

# Chord shapes for guitar and keys: worked out from the chord's name, nothing stored, no library

## Context and Problem Statement

A member who does not know a chord of a sheet leaves the app to look it up on a chord site, which shows shapes beside its sheets. After transposing ([BR-18.10](../spec/01-functional-requirements.md#fr-18-chord-sheets--mvp-stage-1)) the shapes there are for the wrong chords. The owner asked for shapes for guitar and keyboard, advanced chords included, that follow the transposing and make adding a sheet no harder, on a site that is in use. [ADR-0025](0025-wrapped-sheets-and-chordpro.md) left the "no library" choice open for exactly this request. Looking into it also showed that some usual spellings (`C6/9`, `C7(b9)`, `Cm(maj7)`, `B♭`) were not read as chords, so that a line holding one was shown as words and stayed behind when the sheet was transposed.

## Decision Drivers

* Pasting a sheet stays all there is to do; sheets already stored get shapes too
* The shapes always belong to the chords on screen, also after transposing
* A wrong shape is worse than none
* No risk for the data of a live site; no new dependency unless it clearly earns its place ([ADR-0018](0018-dependency-supply-chain-policy.md))

## Considered Options

* Work the shapes out from the chord's name, in the app's own code
* A chord library or a ready-made table of shapes from npm
* Store shapes in the database, entered by members

## Decision Outcome

Chosen option: "Work the shapes out from the chord's name, in the app's own code", because then there is nothing to enter, store or migrate, and transposing needs no special case: a moved sheet simply has other chord names.

* **One reader for chord names** (`src/lib/music/chord-name.ts`) for recognising a line of chords, transposing it and reading the notes of a chord. The missing spellings are added there, for all three at once.
* **Guitar** (`src/lib/music/chord-shapes.ts`): two short tables hold the shapes players know, open chords and barre shapes that move along the neck. For every other chord the neck is searched for shapes that hold the right notes, have the right bass and can be held by four fingers over four frets; the easiest comes first. Up to three shapes, each in another place on the neck. A guitar may leave out the fifth of a chord of four or more notes, and the ninth of an 11th or 13th chord.
* **Keys:** the notes in close position, 9ths and above on top; over another note of the chord, the inversion.
* **A name it does not understand gets no shape**, and says so; so does a rare chord no hand can hold on a guitar, such as `C7b9/B`.
* **Keys and a capo.** With a capo the sheet names the shapes the guitarist holds, which sound higher. The sheet is shown as typed all the same, also with *Keys*; a switch, *As it sounds*, moves it up by the capo for a keyboard that plays along. At first choosing *Keys* did that by itself; the owner found that a sheet must not differ from what was typed unless a member asks for it (changed the same day).
* **Which key was noted.** With a capo, members note either the key the song sounds in or the key of the typed chords. Asking for one of them would need every stored sheet to be checked, so the chords decide: the key they fit better is theirs (`src/lib/music/sheet-key.ts`).
* **Names after transposing** come from the key the chords land in, taken as the twelve notes nearest to it in the circle of fifths; the bass of a slash chord is named from its chord. One fixed list of names (always `F#`) was the alternative; it is simpler, but writes `Ab C# Eb` in A flat.
* **Chosen on the device:** the instrument and whether shapes are shown, like the text size.
* **In the sheet, chords are not buttons.** They can be tapped, but do not take the focus: a sheet has a hundred of them, and a focused one would take the Space key from the scroll. The list of shapes has a real button for each chord.

### Consequences

* Good, because every sheet has shapes from the day this ships, with no migration and nothing to maintain.
* Good, because a line with one of the added spellings is now shown as chords and transposed.
* Bad, because the search weighs what is easy by a formula. For rare chords a guitarist may prefer another shape than the first; the other two are a tap away.
* Bad, because a line that used to be shown as words can now be shown as chords. It is so only for lines made of nothing but chords, one of them in an added spelling.
* Neutral: standard tuning and right-handed pictures only.

### Confirmation

* `src/lib/music/chord-shapes.test.ts`: every kind of chord on every root and over every bass (more than 1,100 names) has a shape; each shape is checked from the strings up for foreign notes, missing notes, the bass, its width and its fingers; the usual shapes come first for a list of common chords.
* `src/lib/music/sheet-key.test.ts`, `src/lib/music/transpose.test.ts`: which key was noted, the names in each key, and a sheet with a capo as typed and as it sounds.
* `src/lib/music/chord-name.test.ts`: the notes of some 70 spellings; words are not chords; hostile input is read in linear time.
* Before release the old and the new reader were compared on 300,000 random lines of chords, marks and words in the old spellings: every line was read and transposed the same.

## Pros and Cons of the Options

### A library or a table from npm

* Good, because it would save writing the tables and the search.
* Bad, because no single package fits (npm registry, 2026-12-26): `chordsheetjs` is GPL-2.0, which the licence gate refuses; `@tombatossals/chords-db` holds a fixed list and was last published in 2019; `svguitar` only draws; `@tonaljs/chord` is well used and maintained but knows notes, not guitar shapes.

### Shapes stored in the database

* Good, because a band could keep its own way to play a chord.
* Bad, because somebody has to enter every one, and transposing makes them wrong. It can still come on top of this decision: a ChordPro `{define: …}` line in a sheet, which is already stored and shown as nothing today, needs no migration either.

## More Information

Amends [ADR-0025](0025-wrapped-sheets-and-chordpro.md) (which spellings are chords; the "no library" choice is confirmed). Requirements: BR-18.14 to BR-18.16.
