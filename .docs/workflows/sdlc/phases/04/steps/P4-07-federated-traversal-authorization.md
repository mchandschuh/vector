# Step P4-07 — Federated traversal authorization and disclosure

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P4-07`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P4-02`, `P4-04` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/04/decisions.md#P4-D5`
2. `.docs/workflows/sdlc/phases/01/todo.md` §7 bounded graph traversal row
   (`traverseGraph` current contract: typed predicate allow-lists, inverse labels,
   depth/node/path caps, cycle protection, truncation metadata)
3. `.docs/workflows/sdlc/phases/04/reconciliation-ledger.md` (traversal row)
4. `.docs/long-term-planning/answers_01.md` §Multi-tenancy (Q147–159) (why namespace
   installation ≠ isolation, and what a real authorization boundary requires)

## Objective

Write `phases/04/validation.md` disclosure rules and wrap the existing
`traverseGraph` service with a `CrossNamespacePolicy.canTraverse` filter that
returns structured `denied`/`unavailable`/`present` statuses per node, applied
before any graph or semantic expansion, with no existence/type/title leakage beyond
policy.

## Non-negotiable boundary for this step

| Core owns | Module (sdlc) owns |
| --- | --- |
| Authorization filter wrapping `traverseGraph`; structured status envelope; leakage prevention | Nothing new in this step |

## Numbered delivery steps

1. **Design:** Reconcile `phases/04/validation.md` disclosure rules and `P4-D5`
   against the current `traverseGraph` service contract (Phase 01 §7). Define the
   exact envelope shape distinguishing `denied` (policy said no), `unavailable`
   (namespace missing/expired/unreachable), and `present` (returned with content).
2. **Implementation:** Add the authorization filter and structured status envelope.
   Ensure a `denied` or `unavailable` entry never carries content fields (title,
   type, or any payload) beyond its status and qualified ref.
3. **Tests/audit:** Add fixtures proving `denied`, `unavailable`, and `present`
   results are distinguishable in one response; prove a `denied`/`unavailable` entry
   never leaks existence/type/title; prove the entry never silently disappears from
   the result set.
4. **Commit:** After fixture evidence, `npm run typecheck`, `npm run lint`, and
   `git diff --check` pass, commit `Add federated traversal authorization`.

## Explicit non-goals for this step

Do not implement the shared-library impact query (P4-08) — this step only adds the
generic authorization filter that P4-08 will reuse.

## Definition of done

- `P4-07` in `phases/04/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- Existing same-namespace traversal depth/node/path caps and cycle protection are
  unchanged (rerun the Phase 01 traversal test file to confirm no regression).
