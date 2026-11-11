# Step P5B-03 — Impact indexes and traceability matrices

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5B-03`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-11` proven (per `todo.md`'s "Two ordered checkpoints" section and
the Phase 5B section header's prerequisite note), and `P5B-02` proven.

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

1. `phases/05/domain-model.md` (extend with this row's own new section; reconcile
   against P5B-01's/P5B-02's existing sections)
2. `.docs/workflows/sdlc/phases/04/domain-model.md` (`sharedLibraryImpact`'s live
   query, which this row's derived index must not duplicate)
3. `modules/sdlc/tests/integration/sharedLibraryImpact.integration.test.ts` (the
   existing live-query fixture this row's derived-index fixture must match)

## Objective

Add derived structures summarizing dependency/impact and requirement-to-evidence
traceability.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| The generic derived-structure generation/refresh service contract | SDLC-specific impact-index/traceability-matrix content, if module-specific |

## Numbered delivery steps

1. **Design:** Write `domain-model.md`'s impact-index and traceability-matrix
   shapes; reconcile against Phase 04's `sharedLibraryImpact` query (an existing
   real-time impact query) to avoid duplicating that mechanism — these are derived/
   cached structures, not a replacement for the live query.
2. **Implementation:** Add the derived-structure generation/refresh service.
3. **Tests/audit:** Add a fixture proving an impact index's derived result matches
   the live `sharedLibraryImpact` query result for the same fixture; a fixture
   proving a traceability matrix reflects a requirement's current evidence chain.
4. **Commit:** `P5B-03-impact-and-traceability: Add impact indexes and traceability matrices`.

## Explicit non-goals for this step

Do not implement context bundles/community summaries (P5B-04) or replace the live
Phase 04 `sharedLibraryImpact` query — this row's derived index is an accelerator
cache alongside it, never a substitute.

## Definition of done

- `P5B-03` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- The derived impact index's result matches the live `sharedLibraryImpact` query
  result for the same fixture.
