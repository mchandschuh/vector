# Phase 09 Domain Model and Representation Reuse

## Purpose

Define the conceptual product-discovery/design model while forcing every durable representation through an explicit reuse/new-type decision. This document is design guidance; the closed result is created by P9-01/P9-02 and the representation-specific rows.

## Representation matrix

| Concept | Preferred/reuse candidate | Phase 09 rule |
| --- | --- | --- |
| Human product idea / source | existing exact raw command/source provenance; `change-request` considered | P9-03 chooses one; never infer downstream truth from text |
| Product / v1 boundary | first-class `product` record | B0025 amends P9-D01; `feature` is a distinct product capability/slice and historical feature records are not silently reclassified |
| Product capability | existing `feature` | Product contains features; feature identity and lifecycle remain distinct from product identity |
| Interaction preference | new/compatible presentation-only record | no semantic readiness dependency; distinct from P8 execution agent profile |
| Requirement | existing `requirement` | preserve existing kinds, criteria/invariants, immutable successor behavior |
| Acceptance criterion identity | existing nested criterion plus product-scoped allocator/registry as required | monotonic, non-reused, exact P7 maps refresh on successors |
| Assumption / ambiguity / contradiction | one governed planning-issue family or approved reuse | P9-18 closes shape/endpoints/carry policy before P9-19 persistence |
| Risk classification | structured evaluation/receipt or approved record representation | `unclassified` is explicit; no “no risk found == low risk” inference |
| Human question | existing `clarification-request` | add semantic equivalence/ordering policy only |
| Architecture decision | existing decision semantics plus Phase 09 proposal DTO | alternatives/tradeoffs are proposal inputs; selection uses named authority |
| Pre-commit architecture/system/component design | `design-spec`/approved new representation | do not overload existing commit-scoped `design-brief` |
| Test case/step | existing Phase 02 test contracts | generated tests are planned artifacts, not execution evidence |
| Traceability/coverage | existing P7 mappings/evaluator | exact current versions + stable nested IDs; no parallel evaluator |
| Application | first-class `application` record | An independently identifiable product-realizing software system; release and deployment remain separate |
| Component | first-class `component` record for application internals | B0025 amends P9-D13 for monolith/distributed modeling; component remains distinct from application identity |
| Bounded context | first-class `bounded-context` record | Explicit semantic boundary owned by an application; one application may contain multiple contexts |
| Application interface | first-class `application-interface` record | Callable/query/command/integration boundary exposed by an application or bounded context |
| Event contract | first-class `event-contract` record | Versioned message contract with explicit compatibility; not an execution event or broker delivery fact |
| Data domain | first-class `data-domain` record | Governed data ownership domain, distinct from physical persistence |
| Data store | first-class `data-store` record | Physical/logical persistence resource, distinct from data-domain ownership |
| Release / deployment | existing `release` / `deployment` vocabulary | Remain separate delivery/placement concepts; neither substitutes for `application` identity |
| Product-scoped implementation unit | existing `work-item` where compatible | P9 materializes exact repository-bound scoped work for P7 |
| Planned commit | existing P6/P7 contract | produced/finalized through existing downstream services, not a new P9 type |
| Commit-scoped design | existing `design-brief` | requires exact planned commit/repository/base snapshot |
| Execution/review/evidence | existing P6/P8/Phase 02 contracts | host observed, independent review, no model assertion as evidence |

## Artifact progression

```text
source idea
  -> product boundary
  -> requirements + criteria
  -> planning issues + risk
  -> clarification answer/default/decision
  -> architecture drivers/decision
  -> design-spec system/component/interface entries
  -> test strategy + test cases/steps
  -> exact P7 traceability + coverage
  -> repository-bound work-item
  -> P7 decomposer planned-commit proposal
  -> existing design-brief / P6 readiness / P8 execution
```

## Relationship governance

Every new or extended record type must be reconciled against the installed relationship-definition endpoint allowlists and temporal carry policy before use. A predicate name that sounds semantically correct is insufficient if its endpoint definitions exclude the new type. Rejections remain non-mutating. Derived/source/affected-by/supersession relations must retain exact provenance where downstream freshness depends on the exact version.

## Authority annotations

Each durable derived artifact records the producing role/profile/policy version, bounded source refs/context digest, assumptions/uncertainty state, and the named authority that may finalize it. A structurally valid agent proposal is still not approval, evidence, dispatch authority, or acceptance.

## P9-44 AgentWorkDefinition adoption boundary

P9-44 adopts the generic `AgentWorkDefinition` substrate at
[`agent_work_definition_detailed_design.md`](../../workflow/agent_work_definition_detailed_design.md).
It does not add a Phase 09 domain record or runtime behavior. New model-backed
Phase 09 work from P9-45 onward is authored as a trusted module contribution
and admitted into generic Workflow coordination; Workflow remains the sole
readiness, queue, lease, and context authority.
