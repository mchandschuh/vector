# Step P4-02 — Define `QualifiedLogicalRef` and `CrossNamespacePolicy`

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P4-02`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P4-01` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/04/README.md` (ownership boundary)
2. `.docs/workflows/sdlc/phases/04/decisions.md#P4-D1` and `#P4-D2`
3. `.docs/workflows/sdlc/phases/04/reconciliation-ledger.md` (module registry read
   path row)
4. `.docs/workflows/sdlc/plan.md` §9 (`QualifiedLogicalRef`/`CrossNamespacePolicy`
   illustrative interfaces — treat as target-state sketches, not final)
5. `src/core/contracts/` current module/registry interfaces (read the actual source
   before drafting `interfaces.md`)
6. `.cline/skills/domain-module-development/SKILL.md`

## Objective

Write `phases/04/interfaces.md` defining `QualifiedLogicalRef`,
`CrossNamespacePolicy`, and `PolicyDecision`; implement the core TypeScript
interfaces and a default fail-closed `CrossNamespacePolicy` that denies every
namespace pair until a module explicitly permits it.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| `QualifiedLogicalRef`, `CrossNamespacePolicy`, `PolicyDecision` interfaces; default fail-closed policy implementation | Nothing yet — no module declares a permission in this step |

## Numbered delivery steps

1. **Design:** Write `phases/04/interfaces.md` defining `QualifiedLogicalRef`
   (`namespace`, `logicalId`, optional `versionId`), `CrossNamespacePolicy`
   (`canCreate`, `canTraverse`), and `PolicyDecision`. Reconcile against the actual
   current module-registry read path named in `reconciliation-ledger.md` — do not
   copy the `plan.md` §9 sketch verbatim without checking current source.
2. **Implementation:** Add the core TypeScript interfaces under `src/core/contracts/`
   (or the reconciled equivalent location) and a default `CrossNamespacePolicy`
   implementation that denies every namespace pair by default.
3. **Tests/audit:** Add focused unit tests proving: a bare ID is rejected as a
   cross-namespace endpoint; a qualified ref of the same logical ID is accepted for
   resolution (but not yet for write); and the default policy denies every pair
   without an explicit permitting definition. Run the focused test file, `npm run
   typecheck`, `npm run lint`.
4. **Commit:** After focused evidence and `git diff --check` pass, commit
   `Add QualifiedLogicalRef and CrossNamespacePolicy contracts`.

## Explicit non-goals for this step

Do not implement the cross-namespace assertion write path (P4-04), any schema
(P4-03), or CLI routing (P4-06). This step defines contracts and a fail-closed
default only.

## Definition of done

- `P4-02` in `phases/04/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- No regression in Phase 01–03 evidence (rerun any test file touched incidentally).
