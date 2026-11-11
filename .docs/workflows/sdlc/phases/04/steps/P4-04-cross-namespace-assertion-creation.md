# Step P4-04 — Cross-namespace assertion creation

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P4-04`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P4-02`, `P4-03` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/04/interfaces.md` (`CrossNamespacePolicy` flow, from
   P4-02)
2. `.docs/workflows/sdlc/phases/04/decisions.md#P4-D2` and `#P4-D3`
3. `.docs/workflows/sdlc/phases/04/reconciliation-ledger.md` (direct-write and
   assertion rows)
4. `src/core/assertions/RelationshipAssertionService.ts` (current
   `createInTransaction` contract)
5. `src/core/relationships/RelationshipMutationCoordinator.ts` (current same-namespace
   lock ordering)
6. `.docs/workflows/sdlc/phases/02/decisions.md#p2-d5--atomic-durable-plan-explicit-external-side-effects`
   (atomic plan boundary precedent)
7. `.docs/workflows/sdlc/phases/04/validation.md` (write this doc as part of step 1
   if not yet present, or reconcile if present)

## Objective

Implement cross-namespace relationship-assertion creation: qualified endpoints
resolve, both endpoint namespaces' applicable modules and the governing
relationship-type definition are evaluated via `CrossNamespacePolicy`, then the
assertion is written in one transaction with explicit authority/provenance. Any
rejection rolls back with no partial write.

## Non-negotiable boundary for this step

| Core owns | Module (sdlc) owns |
| --- | --- |
| Qualified-endpoint resolution helper; cross-namespace assertion adapter; transaction/lock ordering across namespace pair; rollback | Declaring which SDLC predicates permit cross-namespace use (already declared in P4-03) |

## Numbered delivery steps

1. **Design:** Reconcile `interfaces.md`'s `CrossNamespacePolicy` flow,
   `validation.md`, and `P4-D2`/`P4-D3` against
   `RelationshipAssertionService.createInTransaction` and the module registry read
   path. Record the exact lock-ordering rule (e.g., alphabetical namespace ID order)
   to avoid deadlock between two namespace-scoped locks.
2. **Implementation:** Add the qualified-endpoint resolution helper and the
   cross-namespace assertion adapter described in `reconciliation-ledger.md`. Reject
   any write where either policy or the definition does not explicitly permit the
   pair. Do not create a same-namespace-style direct edge for a cross-namespace pair.
3. **Tests/audit:** Add PostgreSQL integration tests proving atomic rollback on
   policy/definition rejection with a read-after-rejection non-persistence assertion.
   Add a synthetic non-SDLC module conformance test proving the same mechanics work
   for a module other than `sdlc`, per
   `.cline/skills/domain-module-development/SKILL.md`'s portability-proof
   requirement.
4. **Commit:** After integration/unit evidence, `npm run typecheck`, `npm run lint`,
   and `git diff --check` pass, commit `Add cross-namespace assertion creation`.

## Explicit non-goals for this step

Do not implement CLI routing (P4-06), traversal authorization (P4-07), or any SDLC
query built on top of this write path (P4-08/P4-09) — this step is the write path
only.

## Definition of done

- `P4-04` in `phases/04/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- The synthetic non-SDLC module portability fixture passes without importing SDLC
  module code.
