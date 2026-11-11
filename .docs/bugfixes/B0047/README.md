# B0047 — Align test-planner live session evidence
## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Remove a model-behavior-coupled live assertion while preserving every P9-69/P9-76 authority,
proposal-validation, object-graph, receipt, and teardown gate.

## Observed defect

Explicit-live aggregate `audit-log-all-1790874470-49339` showed the test planner completed a
provider-backed claimed-manifest session, called the admitted proposal tool, produced a
host-valid bounded proposal, captured the object graph, and tore down. B2 alone failed because
the model did not redundantly call `read-bounded-context` after receiving the same compiled
bounded context in its rendered prompt.

P9-69 requires the exact profile/capability/manifest/restricted-session path and trusted
proposal tools; it does not require a model-selected read call when exact bounded context is
already supplied by the host.

## Scope

- Require completed/cleaned provider session plus admitted proposal host call in B2.
- Keep B3 host validation/authority denials, B4 graph, T1 teardown, and receipt gating intact.
- Extend the existing source-contract regression and rerun the live owner.

## Non-goals

- Do not bypass proposal validation, context digest/source refs, manifest/tool admission,
  provider execution, teardown, or receipt checks.

## Plan

| Commit | Outcome | Validation | Subject |
| --- | --- | --- | --- |
| C1 | Evidence matches P9-69 authority contract without requiring redundant read selection. | focused tests; syntax; live owner | `B0047-C1: Align test planner live session evidence` |

## Status

Focused live-contract/authority regressions passed 4/4; syntax, typecheck, and diff checks
passed. Fresh provider-backed owner `b0047-live-1790875472-98202` passed
H1/H2/H3/B1/B2/B3/B4/T1/E1, persisted a valid current-run receipt, and proved
container/data/artifact absence. Proposal validation and all authority gates remained active.