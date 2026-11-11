# Step P7-08 — Focused decomposer role

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P7-08`. Workflow mapping: bounded W10
dynamic child work. Prerequisite: `P7-07` proven.

## Required reading

1. `../README.md`, `../todo.md`, and `../../06/domain-model.md`
2. `../../06/readiness-and-chunking.md` deferred split/batch rules
3. `../../../../workflow/workflow_module_detailed_design.md` §§8, 33–34, 49, 56–57
4. `.docs/long-term-planning/automation_role_pipeline_and_decomposition_lessons.md`
5. `../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md`
   (upstream eligibility and product-scoped criterion direction)

## Objective

Add one bounded inference-assisted role that proposes coherent planned-commit successors
and execution-package drafts for one upstream-eligible scoped work item. It cannot
execute, self-approve, self-close, allocate acceptance-criterion IDs, blindly text-slice,
or create final proof.

## Numbered delivery steps

1. **Design:** Define one work-item input, exact context/budget, successor/dependency/
   finalization schema, validation/rollback boundary, inference provenance/uncertainty,
   execution-package draft, handoff digest, and invalid-result disposition. Require
   exact requirement, product-scoped criterion, invariant, test-case/test-step, and
   checkpoint mappings; reject an input lacking upstream scope/design/test eligibility.
2. **Implementation:** Add closed role request/result handling that persists only a
   attributed proposal through public façades and requires policy/readiness finalization
   before dispatch. Preserve supplied `AC-*` identities without allocating or renumbering
   them.
3. **Tests/audit:** Prove coherent bounded packages, invalid dependency/sequence/finalizer
   rejection, upstream-ineligible input rejection, criterion/invariant/test mapping
   preservation, provenance/uncertainty, no direct execution/closure/dispatch or
   criterion allocation, and handoff integrity.
4. **Commit:** Commit only decomposer contract/implementation/evidence.
   **Proposed commit message:** `P7-08: Add focused decomposer role`

## Explicit non-goals

Do not add parallel writers, automatic batch execution, or a general planner role.

## Definition of done

`P7-08` is `proven` with a focused decomposer that creates no autonomous authority.

## Completion evidence

Proven on 2026-09-16: focused role tests/typecheck,
`npm run audit:phase7-roles -- --strict`, and manifest validation passed mapping,
provenance, eligibility, and authority-boundary checks.