# Step P5B-06 — Resolve hybrid reranking/path-scoring scope

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5B-06`. Refresh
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

1. `.docs/workflows/sdlc/phases/05/decisions.md#open-questions-retained` (this row's
   own open question: whether reranking beyond RRF is adopted as in-scope runtime
   work)
2. `src/core/search/PostgresSearchProvider.ts` (existing RRF `hybridSearch`
   implementation)
3. `.docs/workflows/sdlc/sdlc_deep_research.md#14.5` (path templates; the
   path-scoring mechanism this row evaluates, if adopted)
4. Step `P5B-05`'s semantic-seeded expansion output (this row evaluates whether
   `CurrentContextResult` items produced by that expansion need reranking beyond
   RRF, not a new expansion mechanism)

## Objective

This row's own Design step must explicitly confirm or narrow whether reranking
beyond RRF is in-scope runtime work for this phase, per `decisions.md`'s open
question.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| The minimal path-scoring mechanism, if Design finds it needed | Nothing new in this step |

## Numbered delivery steps

1. **Design:** Evaluate whether the existing RRF fusion in
   `PostgresSearchProvider.hybridSearch` is sufficient for the semantic-seeded
   expansion added by P5B-05, or whether path-scoring (weighting a graph path's
   predicate/distance, per §14.5's path templates) is needed for correct ranking of
   `CurrentContextResult` items that came from expansion rather than direct search.
   Record the decision and rationale in `decisions.md` as an amendment, resolving
   the open question either way.
2. **Implementation:** If Design finds reranking is needed: add the minimal
   path-scoring mechanism it specifies. If not: no implementation; document the
   negative finding.
3. **Tests/audit:** If implemented: add a fixture proving path-scored ranking
   differs correctly from RRF-only ranking on a fixture where the difference
   matters. If not implemented: no new test is required, but the decision
   amendment itself is the required evidence for this row.
4. **Commit:** `P5B-06-reranking-scope: Resolve hybrid reranking and path-scoring scope`.

## Explicit non-goals for this step

Do not implement context token budgets (P5B-07) or extend `includedBecause` (P5B-08)
— this row only resolves whether reranking beyond RRF is in scope, and implements
the minimal mechanism only if Design finds it necessary.

## Definition of done

- `P5B-06` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- `decisions.md`'s open question on reranking/path-scoring scope is resolved either
  way, not left ambiguous.
