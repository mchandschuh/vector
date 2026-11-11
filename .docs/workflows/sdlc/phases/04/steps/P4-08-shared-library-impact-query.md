# Step P4-08 — Shared-library/component impact query

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P4-08`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P4-03`, `P4-07` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/04/domain-model.md` (`Component`,
   `ExternalDependency` schemas from P4-03)
2. `.docs/workflows/sdlc/sdlc_deep_research.md#184-phase-4-cross-repository-operation`
   (shared-library impact query requirement, validation test list)
3. Step `P4-07`'s authorization-filter output (this query must reuse it, not
   reimplement authorization)
4. `.docs/workflows/sdlc/plan.md` §10 (three-repository SDLC gold dataset
   requirement)

## Objective

Write `phases/04/data-flows.md`'s impact-query flow and implement the SDLC-owned
query answering "what depends on this component/library," using the P4-07
authorization filter for every cross-namespace node it visits.

## Non-negotiable boundary for this step

| Core owns | Module (sdlc) owns |
| --- | --- |
| The authorization filter reused from P4-07 | The impact-query command and its SDLC-specific query composition |

## Numbered delivery steps

1. **Design:** Reconcile `phases/04/data-flows.md` impact-query flow against P4-07's
   traversal filter and the `Component`/`ExternalDependency` schemas from P4-03.
2. **Implementation:** Add the SDLC module query command and its command adapter,
   composing the P4-07 authorization filter rather than reimplementing traversal
   authorization.
3. **Tests/audit:** Add the three-repository (service, UI, shared library) gold
   fixture proving correct, deterministic impact results, including at least one
   authorized-denied case that proves no leakage.
4. **Commit:** After fixture evidence, `npm run typecheck`, `npm run lint`, and
   `git diff --check` pass, commit
   `P4-08-shared-library-impact-query: Add shared-library impact query`.

## Explicit non-goals for this step

Do not implement release/deployment ingestion (P4-09) or proxy/alias merge (P4-10).

## Definition of done

- `P4-08` in `phases/04/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- The impact query never bypasses the P4-07 authorization filter for a
  cross-namespace node.
