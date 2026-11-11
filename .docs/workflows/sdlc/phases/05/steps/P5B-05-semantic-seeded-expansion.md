# Step P5B-05 — Combine bounded graph expansion with semantic seeding

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5B-05`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-11` proven, per `todo.md`'s "Two ordered checkpoints" section and
the "## 3. Graph-aware context assembly and explanations (Phase 5B)" section's own
prerequisite note.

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

1. `.docs/workflows/sdlc/phases/05/README.md#current-source-reconciliation`
   (`CurrentContextService`/`traverseGraph` already exists; this row extends the
   facade, does not replace it)
2. `phases/05/interfaces.md` (write this doc as part of step 1 if not yet present)
3. `src/core/context/CurrentContextService.ts`, `src/core/traversal/
   GraphTraversalService.ts` (current `CurrentContextRequest`/`traverseGraph`
   contract, existing `because()` helper, bounds `maxDepth`/`maxNodes`/`maxPaths`)
4. `tests/unit/context/CurrentContextService.test.ts` (existing single-anchor
   regression suite this row must not break)

## Objective

Extend `CurrentContextService`/`traverseGraph` to accept a semantic-search seed set
as additional anchors, not only an explicit single anchor.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| The generic bounded-graph-expansion + semantic-seed facade extension | Nothing new in this step |

## Numbered delivery steps

1. **Design:** Write `interfaces.md` extending `CurrentContextRequest` to accept
   multiple seed anchors (from a prior semantic search) alongside the existing
   single `anchor`; reconcile against `traverseGraph`'s existing bounds
   (`maxDepth`/`maxNodes`/`maxPaths`) and cycle-safety, which must not change for
   the existing single-anchor callers (regression-safe extension only).
2. **Implementation:** Extend `GraphTraversalService`/`CurrentContextService` to
   start the bounded BFS from a seed set; preserve the existing `includedBecause`
   mechanism, adding a semantic-seed reason variant.
3. **Tests/audit:** Add a unit test proving a multi-seed expansion returns
   deterministic, bounded results; a regression test proving existing single-anchor
   callers (`tests/unit/context/CurrentContextService.test.ts`) are unaffected.
4. **Commit:** `P5B-05-semantic-seeded-expansion: Combine bounded graph expansion with semantic seeding`.

## Explicit non-goals for this step

Do not resolve hybrid reranking/path-scoring scope (P5B-06), add context token
budgets (P5B-07), or extend `includedBecause`'s semantic-only reason text (P5B-08,
which builds on this row's seed variant) — this row only adds the multi-seed
expansion mechanism itself.

## Definition of done

- `P5B-05` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- The existing single-anchor regression suite passes unchanged.
