# Recipe: Adding a Feature

Goal G-4: a new feature should be a **small, mechanical change**. Example used below: "Practice notes per song" (members jot practice tips with a date).

## Checklist

1. **Spec (10 min).** Add an FR entry to [01-functional-requirements](../spec/01-functional-requirements.md) with user stories, business rules and acceptance criteria; add screen/route in [03](../spec/03-screens-and-ux.md); add tables to [04](../spec/04-data-model.md) and operations to [05](../spec/05-api-contracts.md); add a row to the [traceability table](../spec/07-roadmap-and-traceability.md#traceability).
2. **ADR (only if needed).** New dependency, new integration, new cross-cutting pattern, or anything hard to reverse → copy [`docs/adr/0000-template.md`](../adr/0000-template.md).
3. **Create the feature folder** `src/features/practice-notes/`:
   - `schema.ts` — Drizzle table with `band_id`, composite FK to `songs(band_id,id)`, audit columns. Export from `src/db/schema/index.ts`.
   - `validation.ts` — Zod input schemas.
   - `service.ts` — functions taking `(ctx, input, deps)`; authorise, apply rules, run **one transaction**, call `recordActivity(...)`.
   - `queries.ts` — read models (always filter by `ctx.bandId`).
   - `actions.ts` — `'use server'`; parse → `requireMember()` → service → `ActionResult` → `revalidatePath`.
   - `components/` and `index.ts` (public API for other features).
4. **Migration.** `npm run db:generate`, review the SQL, add comments for anything hand-written; run `npm test` (migration test).
5. **Register operations** in `src/lib/operations.ts` (name, required role). The authz matrix test fails until you do.
6. **Route/UI** under `src/app/(app)/…` — thin page calling `queries`, rendering feature components. Ensure empty state, mobile layout, keyboard use.
7. **Tests.** Service tests for each AC; constraint tests for new DB rules; authz matrix passes; component test only for non-trivial interaction.
8. **Docs.** Update the [member guide](usage.md) (what a band member needs to know, nothing technical); add a `CHANGELOG.md` line under *Unreleased* (mention migrations).
9. **`npm run verify`.**

## Rules of thumb

| If you need… | Do this |
|---|---|
| To use another feature's data | Import from its `index.ts`, never its internals |
| A stat about plays | Derive it from `setlist_items` — don't store it ([ADR-0006](../adr/0006-song-suggestion-performance-separation.md)) |
| Delete something with history | Archive instead ([ADR-0012](../adr/0012-archive-instead-of-delete.md)) |
| An external service | Put it behind an interface in `src/lib/integrations/`; core flows must work without it |
| A new role/permission | Don't. Discuss via ADR first ([ADR-0005](../adr/0005-authorization-model.md)) |
| Data that belongs to one member, not the band | Filter every query by the owner and answer `NOT_FOUND` to everyone else; keep it out of the activity log ([ADR-0024](../adr/0024-personal-playlists.md)) |
| To see it in the activity feed | Call `recordActivity` inside the service transaction |

## Effort target

For a feature of this size (one table, three operations, one screen): about 2 hours including tests and docs. If it takes much more, the architecture is leaking — write an ADR and fix the recipe.
