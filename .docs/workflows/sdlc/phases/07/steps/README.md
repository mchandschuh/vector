# Phase 07 Implementation Steps — Review, Readying, and Observability

This directory turns each row of [../todo.md](../todo.md) into one standalone,
agent-executable prompt. `todo.md` is authoritative. Each prompt names its generic
Workflow mapping, but Phase 07 owns interlaced delivery order and evidence for the
first SDLC reference case.

Phase 07 begins by establishing four bounded upstream contracts before it processes
ready-to-execute work: P7-01 eligibility/readiness, P7-02 exact traceability, P7-03
authorized graph-answer results, and P7-04 policy-aware coverage evaluation. The future
product-discovery direction in
[`sdlc_product_discovery_and_audit_traceability.md`](../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md)
remains the design source for the boundaries around those contracts. Phase 07 does not
turn raw product intent into an unrestricted product-discovery runtime.

The remaining execution order is conditional on P7-01 through P7-04 being runtime-proven
in their own reconciled delivery ledger. Later steps consume their exact results and may
not fabricate readiness, mappings, graph answers, coverage, authority, or evidence.

## Dossier and boundary requirements

Refresh `.docs/current-task/{todo,notes,review}.md` before every step under the
[process skill](../../../../../../.cline/skills/process/SKILL.md). No step may claim a
proposed capability is runtime available without its named evidence.

Agent output is proposal/observation only. Human answers/approval are human-attributed;
runner capture and Phase 02 ingestion remain the source of durable execution facts.
The readiness evaluator and final-handoff compiler are deterministic services, not
agent roles; focused planning/package synthesis may use attributed inference before the
planned commit is finalized.

Every role/package/status/review/fixture path must preserve exact requirement,
product-scoped acceptance-criterion (`AC-{number}-{short-description}`), invariant,
test-case, test-step, checkpoint, snapshot, and evidence references as applicable. A
related test or inferred commentary is never sufficient coverage or acceptance evidence.

## Execution order

| Order | Step | Workflow mapping | Depends on |
| --- | --- | --- | --- |
| 1 | [P7-01](./P7-01-eligible-scoped-work-and-readiness.md) | upstream readiness / U1 | Phase 06 gate |
| 2 | [P7-02](./P7-02-exact-traceability-and-mappings.md) | upstream traceability / U2 | P7-01 |
| 3 | [P7-03](./P7-03-authorized-graph-answer-results.md) | upstream graph answers / U3 | P7-01, P7-02 |
| 4 | [P7-04](./P7-04-policy-aware-coverage-evaluation.md) | upstream coverage / U4 | P7-01, P7-02 |
| 5 | [P7-05](./P7-05-phase7-decisions-and-adoption.md) | W7, bounded W9/W10 | Phase 06 gate; P7-01 through P7-04 |
| 6 | [P7-06](./P7-06-independent-review-and-revision-state-machine.md) | W7 | P7-05 |
| 7 | [P7-07](./P7-07-human-inbox-and-readiness-unblocking.md) | bounded W10 | P7-03, P7-05, P7-06 |
| 8 | [P7-08](./P7-08-focused-decomposer-role.md) | bounded W10 | P7-07 |
| 9 | [P7-09](./P7-09-focused-design-explorer-role.md) | bounded W9 | P7-07 |
| 10 | [P7-10](./P7-10-observability-and-run-health-contract.md) | cross-cutting | P7-04, P7-05, Phase 06 gate |
| 11 | [P7-11](./P7-11-readying-execution-review-fixture.md) | W7 + bounded W9/W10 proof | P7-06 through P7-10 |
| 12 | [P7-13](./P7-13-hello-world-automation-pipeline.md) | execution simulation / long-term vision proof | P7-11 |
| 13 | [P7-12](./P7-12-audit-matrix-and-phase-gate.md) | Final gate | P7-01 through P7-11, P7-13 |

Generic Workflow storage remains core-owned and domain-neutral; no module may ship
private DDL. Do not add parallel writers or automatic merge/push/deploy in Phase 07.