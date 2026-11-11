# Step P5B-08 — Extend `includedBecause` to semantic-only candidates

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5B-08`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-11` proven (per `todo.md`'s "Two ordered checkpoints" section and
the Phase 5B section header's prerequisite note), and `P5B-05` proven.

## Local PostgreSQL credentials

For credentialed local PostgreSQL validation, use the repository-local environment
file `/home/michael/src/personal/vector/.env`. The relevant variables are
`VDB_POSTGRES_USER` and `VDB_POSTGRES_PASSWORD`.

Do not print, quote, copy, commit, or include either value in logs, prompts, dossiers,
event artifacts, or final reports. Use the process-local configuration procedure in
`/home/michael/src/personal/vector/docs/development-postgres.md`; map the PostgreSQL
values to the `VDB_DB_*` variables required by the application/tests only in the
child process that runs the validation command.

## Required reading (in order)

1. `src/core/context/CurrentContextService.ts` (the existing `because()` helper:
   `anchor`, `path:...`, or `returned-by-current-graph`)
2. `.docs/workflows/sdlc/sdlc_deep_research.md#14.2` Step 9 (why-included
   explanation example format)
3. Step `P5B-05`'s semantic-seeded expansion output (this row's new reason variant
   is wired into that expansion path, not a new expansion mechanism)

## Objective

Every included item, including a semantic-only match with no direct graph path,
must carry a compact, truthful reason.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| The extended `includedBecause`/`because()` reason variant | Nothing new in this step |

## Numbered delivery steps

1. **Design:** Extend `CurrentContextService`'s existing `because()` helper
   (currently: `anchor`, `path:...`, or `returned-by-current-graph`) to add a
   `semantic-only, similarity <score>` reason variant, per §14.2 Step 9's example
   format.
2. **Implementation:** Wire the new reason variant into the P5B-05 semantic-seeded
   expansion path.
3. **Tests/audit:** Add a fixture proving a semantic-only candidate's
   `includedBecause` reports its similarity score, distinguishing it from a
   direct-assertion or graph-path inclusion.
4. **Commit:** `P5B-08-semantic-included-because: Extend includedBecause to semantic-only candidates`.

## Explicit non-goals for this step

Do not implement the semantic-link proposal workflow (P5B-09) or embedding/model
migration (P5B-10) — this row only extends the why-included explanation text.

## Definition of done

- `P5B-08` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- A semantic-only candidate's reason is distinguishable from a direct-assertion or
  graph-path inclusion in the same result set.
