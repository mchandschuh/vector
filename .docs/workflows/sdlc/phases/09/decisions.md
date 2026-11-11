# Phase 09 Decision Register — Progressive Product Discovery and Design

**Status:** closed policy register for P9-01/P9-03, amended by the adopted B0025
product/application vocabulary contract, the adopted P9-07
contract amendment `phase09-b0010-assumption-contract@1.0.0` and the human/design-authorized
P9-60 amendment `phase09-p9-60-design-spec@1.0.0` and the human/security/privacy/operability-authorized
P9-62 amendment `phase09-p9-62-obligation-applicability@1.0.0`. The exact base policy input is
`phase09-policy-decisions@1.0.0`; each amendment is the exact downstream design authority
for its named representation boundary. A closed policy boundary does not claim
that its downstream runtime consumer has been implemented; later rows own those
contracts and must cite the applicable exact policy/amendment version.

## Adoption rule

Phase 09 extends planning before the existing P7/P6/P8 execution boundary while preserving all existing authority, versioning, relationship-governance, readiness, lease, evidence, and review partitions. Generic Workflow/core remains domain-neutral; the SDLC module owns domain semantics but no DDL; external runners own model/tool/Git/process execution; named humans/policies own reserved decisions and acceptance.

Each entry below has exactly one policy disposition. The B0010 amendment adopts the
representation portion of P9-D08 without claiming runtime evidence. The B0025 amendment
establishes first-class product/application/architecture vocabulary without claiming runtime
evidence. `approved` closes a safety,
authority, or reuse boundary for downstream design. `deferred` deliberately leaves a
representation/product-specific choice to its named successor because compatibility or
human authority evidence is not yet owned by P9-01. Neither state is runtime evidence.

## Closed decisions

| ID | Decision | Disposition | Authority | Exact policy version | Consumer / owner | Decision boundary or blocker |
| --- | --- | --- | --- | --- | --- | --- |
| `P9-D01` | Product boundary representation | `approved` | `module:sdlc` with relationship governance | `phase09-b0025-product-application-vocabulary@1.0.0` | B0025-C1–C15; P9-03/P9-04 consumers | Amend the prior feature-as-product decision. Introduce a first-class `product` logical type for durable product identity and boundary facts. `feature` becomes a product capability/slice and remains backward-compatible as a distinct logical type. Existing feature records are not silently reclassified; P9 consumers must migrate to exact `product` references. |
| `P9-D02` | Product intention representation | `approved` | `module:sdlc` | `phase09-policy-decisions@1.0.0` | P9-03 | Select the existing P8 exact raw-command/source-provenance pattern. Preserve raw human source/idempotency separately; do not broaden `change-request` or `feature`, and do not infer normalized truth from prose. |
| `P9-D03` | Repository timing | `approved` | `module:sdlc` under the Phase 09 policy | `phase09-policy-decisions@1.0.0` | P9-01/P9-36 | Deterministic product discovery may precede repository binding; it may not fabricate a repository or agent target. |
| `P9-D04` | Agent timing / target scope | `approved` | `workflow-core + module:sdlc` | `phase09-policy-decisions@1.0.0` | P9-01/P9-37 | The first Workflow-managed planning-agent slice requires exact repository and branch binding. A generic repo-less Workflow target extension is deferred/out of scope. |
| `P9-D05` | Low-risk defaults | `approved` | `human-policy + module:sdlc` | `phase09-policy-decisions@1.0.0` | P9-01/P9-07 | Only explicit versioned policy defaults may apply automatically, and each persists as an attributed assumption, never an inferred fact. |
| `P9-D06` | Architecture authority | `approved` | `human-authority` | `phase09-policy-decisions@1.0.0` | P9-01/P9-58 | Material differences in cost, risk, operations, privacy, security, or reversibility require named human/policy selection. |
| `P9-D07` | Risk policy | `approved` | `module:sdlc + human-authority` | `phase09-policy-decisions@1.0.0` | P9-20/P9-21 | `unclassified` is fail-closed; high-impact, privacy, and security classifications retain the adopted human/policy gates. |
| `P9-D08` | Planning issue representation | `approved` | `module:sdlc` with relationship governance and human-policy amendment authority | `phase09-policy-decisions@1.0.0` + `phase09-b0010-assumption-contract@1.0.0` | P9-07, P9-08, P9-18/P9-19 | Use one first-class `planning-issue` logical family. P9-07 introduces assumption-only v1; P9-18 evolves the same family for ambiguity/contradiction semantics. P9-08 owns the `feature --contains--> planning-issue` endpoint/carry-policy reconciliation. This adopts design only; runtime remains unproven. |
| `P9-D09` | Criterion identity and correspondence | `approved` | `module:sdlc` | `phase09-policy-decisions@1.0.0` | P9-12–P9-15 | Product-scoped criterion IDs are monotonic and non-reused; retention across successors requires explicit correspondence and stale P7 maps are refreshed. |
| `P9-D10` | Clarification representation | `approved` | `module:sdlc` | `phase09-policy-decisions@1.0.0` | P9-25–P9-33 | Reuse `clarification-request`; add semantic-equivalence and ordering policy rather than a second question artifact. |
| `P9-D11` | Graph-before-ask semantics | `approved` | `module:sdlc` | `phase09-policy-decisions@1.0.0` | P9-25–P9-27 | P7 graph answers are bounded, non-authoritative context; Phase 09 owns sufficiency/conflict classification and ask/default/block/reject disposition. |
| `P9-D12` | Pre-commit design representation | `approved` | named human/design authority + `module:sdlc` relationship governance | `phase09-policy-decisions@1.0.0` + `phase09-p9-60-design-spec@1.0.0` | P9-60–P9-65 | Introduce one distinct product-scoped pre-commit `design-spec` family with stable nested design sections. P9-60 persists proposed records only; a later explicitly owned service requires named-human finalization before a design is current. External contracts are exact refs/digests. Use a generic `phase-9-enabled` catalog status; product containment is governed, while semantic source and later `design-brief` links require explicit revalidation or replacement. Existing commit-scoped `design-brief` remains unchanged. This adopts design only; runtime remains unproven. |
| `P9-D13` | Component identity | `approved` | `module:sdlc` | `phase09-b0025-product-application-vocabulary@1.0.0` | B0025-C4/C10–C15; P9-63 consumers | Amend the nested-component preference for the product-realization vocabulary. A first-class `component` record is required to model application internals, including monoliths, while remaining distinct from application, release, and deployment identity. Existing component endpoint and dependency semantics are preserved and extended only through governed definitions. |
| `P9-D14` | Test planning authority | `approved` | `module:sdlc + workflow` | `phase09-policy-decisions@1.0.0` | P9-68–P9-72 | Restricted agents may propose bounded tests only; deterministic/human authority finalizes, P7 traceability/coverage remains authoritative, and generated tests are not evidence. |
| `P9-D15` | Downstream decomposition ownership | `approved` | `module:sdlc + workflow` | `phase09-policy-decisions@1.0.0` | P9-73–P9-79 | Phase 09 materializes eligible scoped work; existing P7 decomposes, P6 owns commit readiness, and P8 owns execution/review. |
| `P9-D16` | External research | `approved` | `human-policy` | `phase09-policy-decisions@1.0.0` | P9-01 | No planning-agent browser/network authority in the first slice; future research must enter through governed exact-source artifacts. |
| `P9-D17` | Live evidence | `approved` | `phase09-gate` | `phase09-policy-decisions@1.0.0` | P9-54/P9-67/P9-76/P9-80 | D/E/F/G require separate live owners selected only by `npm run audit:log-all --allow-live-agents`; provider-free evidence never passes a live row. |
| `P9-D18` | Authority partition | `approved` | `workflow + module:sdlc + runner` | `phase09-policy-decisions@1.0.0` | all | Agents cannot answer human questions, finalize unauthorized decisions, dispatch directly, manufacture evidence, self-review, or receive raw DB/lease/operator-shell authority. |
| `P9-D19` | Obligation applicability and topic selection | `approved` | named human/security/privacy/operability policy authority + `module:sdlc` | `phase09-policy-decisions@1.0.0` + `phase09-p9-62-obligation-applicability@1.0.0` | P9-62 and downstream design/readiness consumers | The listed topics (`identity`, `authorization`, `retention`, `deletion-export`, `encryption-audit`, `recovery`, `observability`) are non-mandatory candidate vocabulary and standards metadata categories, not a fixed checklist. A bounded agent/deterministic proposer may select context-appropriate topics using exact product/scope/user-technology-level/data/system/risk/constraint inputs and propose applicability reasons. The named human/security/privacy/operability policy authority reviews/finalizes applicability and amendments; agents cannot accept risk, assert compliance, finalize design, or silently omit a material fact. Missing facts require exact issue-backed blockers. Frameworks/standards remain exact cited source metadata, never compliance evidence. This adopts policy authority only; P9-62 runtime remains separately unproven. |
| `P9-D21` | Product-realizing application and architecture vocabulary | `approved` | `module:sdlc` with relationship governance | `phase09-b0025-product-application-vocabulary@1.0.0` | B0025-C2–C15 | Add first-class `application`, `bounded-context`, `application-interface`, `event-contract`, `data-domain`, and `data-store` records. A monolith is one application with internal components and contexts; a distributed system uses independently identifiable applications with explicit dependencies and contracts. Release and deployment remain separate delivery/placement records. Architecture/data records require exact endpoint and carry-policy definitions; static definitions do not grant runtime authorization or event/data operation authority. |

## Cross-cutting invariants

1. Every material artifact is immutable/versioned and cites exact source versions where semantics depend on them.
2. Same source idempotency key plus same canonical content replays; changed canonical content under the same key is a non-mutating conflict.
3. Missing, stale, ambiguous, untrusted, incompatible, or unauthorized inputs fail closed with bounded errors and named read-after-rejection assertions.
4. Policy defaults are attributed assumptions, never facts inferred from prose.
5. Agent outputs remain proposals until the owning deterministic/human authority finalizes them.
6. Existing exact readiness/projection/carry-policy mechanisms are composed; Phase 09 does not create a parallel invalidation engine or arbitrary queue.
7. Host observations and Phase 02 receipts remain the only execution/evidence basis; model/session text is not evidence.
8. Provider-free and live-provider evidence are separate and truthfully reported.

## Explicit deferrals and non-goals

Unrestricted target discovery/arbitrary enqueue, repo-less planning agents, arbitrary
external research, autonomous approval/risk acceptance, multi-repository execution,
merge/push/deploy, and general fleet/session-continuation capabilities remain deferred.
P9-01 adds no Phase 09 schema, provider, agent, migration, persistence path, or runtime
capability. Those concerns remain owned by the numbered successor rows and milestone
gates in [`todo.md`](./todo.md).

## P9-44 AgentWorkDefinition amendment adoption

- **Source:** [`agent_work_definition_detailed_design.md`](../../workflow/agent_work_definition_detailed_design.md), adopted from `design_v7.md` after P9-43 closure `86596614061dc49a9104a457d7d3b650e09005b6`.
- **Historical mapping:** pre-amendment P9-44 at `13fc08276f6977d77bd2b821c532b0774e43a19f` was never executed; its old path is archived by Git history and maps to new P9-54. New P9-44 is the amendment/schedule-migration contract.
- **Schedule:** P9-01–P9-43 remain historical; P9-44–P9-53 are inserted; former P9-44–P9-70 shift to P9-54–P9-80.

| ID | Decision | Disposition | Consumer / owner | Boundary |
| --- | --- | --- | --- | --- |
| `P9-D20` | Descriptor-driven generic agent work | approved | P9-45/P9-53 | New Phase 09 model-backed orchestration uses AgentWorkDefinition unless a compatibility exception is approved. |
| `P9-D32` | Single dispatch-readiness authority | approved | P9-49 | AgentWork discovers/registers/dirties only; existing `WorkflowReadinessProvider` alone decides semantic dispatch/queue eligibility. |
| `P9-D33` | Atomic AgentWork batch coordinator | approved | P9-49 | Target effects, transaction-consistent readiness, projection/queue, cursor, and receipt commit in one generic core unit of work. |
| `P9-D39` | Dual async prompts / trusted-module purity | approved | P9-50 | Factories receive the same immutable bounded context exactly once; their restricted arguments are not a sandbox, and purity is enforced through trusted-module admission/audit policy. |
