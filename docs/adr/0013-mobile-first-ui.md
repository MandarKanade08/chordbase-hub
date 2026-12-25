---
status: accepted
date: 2026-12-09
decision-makers: project owner
---

# Mobile-first UI with Tailwind and shadcn/ui; PWA later

## Context and Problem Statement

Members use the app on phones during rehearsals (G-1). The UI must work at 360 px, be accessible, and cost nothing.

## Decision Drivers

* Usable one-handed in a rehearsal room
* Accessibility out of the box
* No runtime third-party requests (privacy, offline potential)
* Fast to build and change

## Considered Options

* Tailwind CSS + shadcn/ui (Radix primitives, copied into the repo)
* A packaged component library (MUI, Chakra)
* Hand-written CSS

## Decision Outcome

Chosen: **Tailwind + shadcn/ui**, system font stack (no web-font requests), bottom navigation on mobile and sidebar on desktop, dark/light via `prefers-color-scheme`. Reordering offers `@dnd-kit` drag **and** up/down buttons for touch/keyboard/accessibility. PWA installability, offline setlist cache and notifications are Phase 2 (FR-15) and require no restructuring.

### Consequences

* Good: accessible primitives, owned code, no runtime dependency lock-in.
* Bad: component code lives in the repo and must be maintained; acceptable.

### Confirmation

Playwright mobile-viewport checks (no horizontal scroll), axe checks, keyboard-only reorder test.

## Implementation notes (UI pass, 2026-12-10)

The decision stands. What is built, and where it differs from the text above:

* **Visual language.** One ink colour, hairline lists, status as dot plus word, 44 px controls on phones that tighten from 768 px; see [03-screens-and-ux](../spec/03-screens-and-ux.md#visual-language). Tokens are CSS variables in `src/app/globals.css`, light by default and dark through `prefers-color-scheme`; the font stack is the system one.
* **Navigation.** Bottom bar with the "+" docked at its end on phones (it floated above the bar at first, which covered row controls); sidebar plus a slim header ("Next: …" chip, **New**) from 768 px. The band name is in the frame on every page.
* **Menus without a library.** The "+" and account menus are one small client component (`components/layout/menu.tsx`: closes on Escape, on an outside click and when a link in it is followed) instead of a Radix dropdown, so no dependency was added ([ADR-0018](0018-dependency-supply-chain-policy.md)). Only `@radix-ui/react-slot` is used from Radix.
* **Reordering: open deviation.** Rows reorder with up/down buttons (touch, keyboard, screen reader) and with native HTML drag-and-drop (mouse only). `@dnd-kit` is **not** installed, so there is no touch drag. Both paths call the same whole-list reorder ([ADR-0014](0014-setlist-ordering.md)). Either add `@dnd-kit` after vetting it under ADR-0018, or amend this ADR to make buttons plus native drag the decision; until then this line records the gap.
* **Confirmation not automated yet.** Playwright and axe arrive with M7. The UI pass was checked by hand at 360 px and desktop widths, in light and dark: no horizontal scroll, controls at least 44 px on phones, reorder by keyboard.

**Amended by [ADR-0026](0026-installable-web-app.md) (2026-12-25):** the site is now installable (manifest and icons). Offline use is still to come.
