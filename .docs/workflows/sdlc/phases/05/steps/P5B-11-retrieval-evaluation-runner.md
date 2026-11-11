# Step P5B-11 — Retrieval evaluation runner

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5B-11`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-11` proven (per `todo.md`'s "Two ordered checkpoints" section and
the Phase 5B section header's prerequisite note), and `P5B-05` through `P5B-08`
proven.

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

1. `phases/05/test-plan.md` (write this doc as part of step 1 if not yet present)
2. `.docs/workflows/sdlc/sdlc_deep_research.md#18.5` "Validation tests" (precision/
   recall/nDCG, multi-hop all-support recall, context-token efficiency)
3. Steps `P5B-05` through `P5B-08` outputs (this runner evaluates their combined
   semantic-seeded expansion, reranking-scope decision, token-budget, and
   why-included behavior, not a new retrieval mechanism)

## Objective

Build a reproducible precision/recall/nDCG, multi-hop all-support recall, and
context-token efficiency evaluation runner against a fixed gold fixture.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| The generic evaluation-runner command/service and its result-record persistence | SDLC-specific evaluation gold datasets and benchmark fixtures |

## Numbered delivery steps

1. **Design:** Write `test-plan.md`'s evaluation methodology: the gold fixture
   format (queries with known-relevant record sets), the metrics computed
   (precision/recall/nDCG@k, multi-hop all-support recall per §18.5's
   validation-tests list, context-token efficiency), and the exact-configuration
   preservation requirement (embedding model/version, fusion method, bounds) on
   every result record.
2. **Implementation:** Add the evaluation-runner command/service and its
   result-record persistence.
3. **Tests/audit:** Add a fixture proving the runner produces identical metrics on
   repeated runs against the same gold fixture and configuration (reproducibility);
   a fixture proving the result record preserves exact search configuration.
4. **Commit:** `P5B-11-retrieval-evaluation-runner: Add retrieval evaluation runner`.

## Explicit non-goals for this step

Do not implement retrieval safety enforcement (P5B-12) or the final Phase 05 quality
gate (P5B-13) — this row only adds the evaluation runner itself.

## Definition of done

- `P5B-11` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- Two repeated runs against the same gold fixture and configuration produce
  identical metrics.
