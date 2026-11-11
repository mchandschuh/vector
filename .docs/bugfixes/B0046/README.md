# B0046 — Repair Phase 09 live-owner product fixtures
## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Allow the requirement-author and architecture-proposal live owners to reach their claimed
Workflow manifests by aligning their product fixtures with the approved exact `product`
contract.

## Observed defect

Explicit-live aggregate `audit-log-all-1790874470-49339` selected all 178 owners. The
requirement-author and architecture-proposal owners passed configuration checks but stopped
before provider execution with `TARGET_NOT_CLAIMED`. Both still seed `refs.product` as
logical type `feature`, while P9-D01 and repository-bound readiness require exact `product`.

## Scope

- Change only the two live-owner fixture records from feature-as-product to schema-valid
  first-class product payloads.
- Add safe readiness/admission diagnostics before claim failure.
- Add a focused source-contract regression and rerun both live owners.

## Non-goals

- No readiness, claim, lease, provider, schema, relationship, or authority weakening.
- No fabricated receipt or promotion claim.

## Plan

| Commit | Outcome | Validation | Subject |
| --- | --- | --- | --- |
| C1 | Exact product fixtures and bounded admission diagnostics in both live owners. | focused regression; syntax; typecheck; live owners | `B0046-C1: Align Phase 09 live product fixtures` |

## Status

Focused regression (2/2), syntax, typecheck, and diff checks passed. Fresh live run
`b0046-live-1790875335-93180` proved both owners reached `auto-dispatch` and a claimed
manifest after the fixture migration. Architecture-proposal then passed B1–B4/T1/E1 and
recorded a valid provider-backed receipt. Requirement-author advanced past claim and exposed
the separate downstream `AGENT_FACADE_PROMPT_TOO_LARGE:32000` defect; B0049 owns that issue.
Wrapper teardown proved container/data/generated-artifact absence.