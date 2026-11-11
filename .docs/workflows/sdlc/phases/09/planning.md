# Phase 09 Implementation Planning — Progressive Product Discovery, Design, and Handoff

**Status:** implementation-handoff plan. P9-01 closed the Phase 09 policy register at `phase09-policy-decisions@1.0.0`; later rows remain implementation work and must cite that exact policy input. This package is derived from the reviewed Phase 09 planning analysis and the observed Phase 02/06/07/08 runtime/audit contracts. It does not itself create runtime capability. `todo.md` and `steps/` define the ordered implementation ledger.

## Objective

Phase 09 extends the existing durable agent/workflow system *upstream* from ready scoped work so a human can begin with a product idea and Vector can progressively construct a policy-bound, traceable product plan. The intended progression is:

```text
human idea
  -> product intention/boundary + interaction preferences
  -> requirements + stable product-scoped acceptance criteria
  -> assumptions / ambiguities / contradictions / risk
  -> graph-grounded clarification and bounded human questions
  -> product requirements-ready
  -> repository binding for the first agentic slice
  -> architecture drivers/options/authorized decisions
  -> pre-commit system/component design
  -> test strategy + bounded test-case/test-step proposals
  -> exact P7 traceability/coverage
  -> P7-compatible eligible scoped work
  -> existing P7 focused decomposition and commit-scoped design
  -> existing P6 planned-commit readiness
  -> existing P8 bounded execution, host observation, ingestion, and independent review
```

Phase 09 does **not** turn an LLM into an autonomous approval authority. Agents propose bounded content through trusted profile-bound tools. Deterministic services and named human/policy authorities own readiness, finalization, risk acceptance, architecture selection where policy requires it, evidence, acceptance, and execution authorization.

## Runtime reuse rules

1. Generic Workflow/core remains domain-neutral and owns durable registration, readiness projection, queue, attempts, leases, waits, reconciliation, context lifecycle, CAS, and mutation primitives.
2. The SDLC module owns product/requirement/design/clarification semantics but no PostgreSQL DDL or private transaction boundary.
3. Phase 09 reuses existing requirement, test-case/test-step, clarification-request, decision, work-item, planned-commit, execution/evidence, review, relationship-governance, and exact traceability contracts unless a step explicitly proves an incompatible semantic gap.
4. Current `design-brief` remains commit-scoped. Pre-commit architecture/system/component design uses the representation decision owned by P9-60.
5. P7 graph-answer supplies bounded non-authoritative context; Phase 09 classifies sufficiency/conflict after retrieval.
6. P7 owns focused decomposition into planned-commit proposals. P6 owns planned-commit readiness. P8 owns bounded agent execution/host observation/review.
7. No new Phase 09 invalidation engine: exact-version dependency, readiness projection, temporal/relationship carry policy, and dirty/re-evaluation mechanisms are composed from existing runtime behavior.
8. Provider-free evidence and live-agent evidence remain distinct. Mock scripts never become live because a flag is supplied; separate live scripts are selected by `npm run audit:log-all --allow-live-agents`.
9. P9-44 adopts the stable descriptor-driven AgentWorkDefinition design as generic Workflow capability; P9-45–P9-53 implement it, P9-54 is the remapped Milestone D gate, and P9-44 itself makes no runtime or promotion claim.

## Milestones and promotion gates

| Milestone | Steps | Scope | Live-agent promotion requirement |
| --- | --- | --- | --- |
| A | P9-01–P9-11 | decisions and deterministic intake | no |
| B | P9-12–P9-24 | requirements core and readiness | no |
| C | P9-25–P9-35 | graph/ambiguity/clarification semantics | no |
| D | P9-36–P9-54 | repository binding + trusted requirement agent | **yes** |
| E | P9-55–P9-67 | architecture + pre-commit system design | **yes** |
| F | P9-68–P9-76 | test strategy + P7 scoped-work handoff | **yes** |
| G | P9-77–P9-80 | P7/P6/P8 composition + final phase gate | **yes** |

Every milestone ends with an evidence-only promotion gate. A gate reviews the milestone commits, reconciles the audit matrix/manifest, runs operator-facing CLI/public-surface evidence, proves negative-path non-mutation and fixture teardown, and records PASS/BLOCKED/FAILED/NOT PROVEN truthfully. A gate never implements missing runtime behavior; defects reopen the earliest owning row.

## Mandatory final transition review

Every P9 step initializes its fresh `.docs/current-task/{todo,notes,review}.md`
dossier by copying the complete `Mandatory final transition review` block from
the step file into `review.md`. The block starts with every checkbox unchecked
and `Final disposition: UNSELECTED`; the agent completes that same block in
place after the last relevant change using fresh evidence. Exactly one of
`CONTINUE`, `STOP_BLOCKED`, or `STOP_DEFERRED` must be selected before the
final commit and executed after it. Record the actual commit hash immediately
after committing and before executing the disposition. A completed commit is
not a stopping condition. `CONTINUE` opens the exact successor and initializes
its dossier in the same run; P9-80 records terminal `PHASE09_COMPLETE` instead.

## Ordered ledger

| Step | Title | Milestone | Prompt |
| --- | --- | --- | --- |
| P9-01 | Close Phase 09 policy decisions | A | [step](./steps/P9-01-close-phase-09-policy-decisions.md) |
| P9-02 | Decision adoption audit and runtime-reuse registry | A | [step](./steps/P9-02-decision-adoption-audit-and-runtime-reuse-registry.md) |
| P9-03 | Product-intention representation reconciliation | A | [step](./steps/P9-03-product-intention-representation-reconciliation.md) |
| P9-04 | Product-boundary representation reconciliation | A | [step](./steps/P9-04-product-boundary-representation-reconciliation.md) |
| P9-05 | Product-intake canonicalization and source idempotency | A | [step](./steps/P9-05-product-intake-canonicalization-and-source-idempotency.md) |
| P9-06 | Exact product-boundary lifecycle | A | [step](./steps/P9-06-exact-product-boundary-lifecycle.md) |
| P9-07 | Versioned low-risk defaults as assumptions | A | [step](./steps/P9-07-versioned-low-risk-defaults-as-assumptions.md) |
| P9-08 | Baseline relationship endpoint and carry-policy matrix | A | [step](./steps/P9-08-baseline-relationship-endpoint-and-carry-policy-matrix.md) |
| P9-09 | Deterministic intake/boundary/default PostgreSQL proof | A | [step](./steps/P9-09-deterministic-intake-boundary-default-postgresql-proof.md) |
| P9-10 | Interaction-profile record and lifecycle | A | [step](./steps/P9-10-interaction-profile-record-and-lifecycle.md) |
| P9-11 | Milestone A promotion gate — deterministic product-intake foundation | A | [step](./steps/P9-11-milestone-a-promotion-gate-deterministic-product-intake-foundation.md) |
| P9-12 | Acceptance-criterion allocator contract | B | [step](./steps/P9-12-acceptance-criterion-allocator-contract.md) |
| P9-13 | CAS-backed allocator state | B | [step](./steps/P9-13-cas-backed-allocator-state.md) |
| P9-14 | Atomic criterion allocation plus requirement mutation | B | [step](./steps/P9-14-atomic-criterion-allocation-plus-requirement-mutation.md) |
| P9-15 | Criterion correspondence and successor semantics | B | [step](./steps/P9-15-criterion-correspondence-and-successor-semantics.md) |
| P9-16 | Closed requirement-proposal DTO | B | [step](./steps/P9-16-closed-requirement-proposal-dto.md) |
| P9-17 | Deterministic requirement finalization/update service | B | [step](./steps/P9-17-deterministic-requirement-finalization-update-service.md) |
| P9-18 | Planning-issue representation and relationship reconciliation | B | [step](./steps/P9-18-planning-issue-representation-and-relationship-reconciliation.md) |
| P9-19 | Planning-issue lifecycle | B | [step](./steps/P9-19-planning-issue-lifecycle.md) |
| P9-20 | Risk/domain-classification contract | B | [step](./steps/P9-20-risk-domain-classification-contract.md) |
| P9-21 | Deterministic risk-policy evaluation | B | [step](./steps/P9-21-deterministic-risk-policy-evaluation.md) |
| P9-22 | Product-level requirements-ready evaluator | B | [step](./steps/P9-22-product-level-requirements-ready-evaluator.md) |
| P9-23 | Deterministic repo-less product/requirements reference fixture | B | [step](./steps/P9-23-deterministic-repo-less-product-requirements-reference-fixture.md) |
| P9-24 | Milestone B promotion gate — requirements core | B | [step](./steps/P9-24-milestone-b-promotion-gate-requirements-core.md) |
| P9-25 | P7 graph-answer composition adapter | C | [step](./steps/P9-25-p7-graph-answer-composition-adapter.md) |
| P9-26 | Graph-context sufficiency/conflict classifier | C | [step](./steps/P9-26-graph-context-sufficiency-conflict-classifier.md) |
| P9-27 | Deterministic ambiguity disposition policy | C | [step](./steps/P9-27-deterministic-ambiguity-disposition-policy.md) |
| P9-28 | Semantic question-equivalence key | C | [step](./steps/P9-28-semantic-question-equivalence-key.md) |
| P9-29 | Question ordering, batching, budget, and duplicate suppression | C | [step](./steps/P9-29-question-ordering-batching-budget-and-duplicate-suppression.md) |
| P9-30 | Structured-answer application mappings | C | [step](./steps/P9-30-structured-answer-application-mappings.md) |
| P9-31 | Structured human-answer application | C | [step](./steps/P9-31-structured-human-answer-application.md) |
| P9-32 | Free-text answer interpretation as proposal | C | [step](./steps/P9-32-free-text-answer-interpretation-as-proposal.md) |
| P9-33 | Targeted readiness dirtying after accepted answers | C | [step](./steps/P9-33-targeted-readiness-dirtying-after-accepted-answers.md) |
| P9-34 | Ambiguity/clarification adversarial fixture suite | C | [step](./steps/P9-34-ambiguity-clarification-adversarial-fixture-suite.md) |
| P9-35 | Milestone C promotion gate — graph and clarification semantics | C | [step](./steps/P9-35-milestone-c-promotion-gate-graph-and-clarification-semantics.md) |
| P9-36 | Exact repository/branch binding | D | [step](./steps/P9-36-exact-repository-branch-binding.md) |
| P9-37 | Repository-bound Phase 09 planning Workflow target/provider | D | [step](./steps/P9-37-repository-bound-phase-09-planning-workflow-target-provider.md) |
| P9-38 | Restricted requirement-author role/profile declaration | D | [step](./steps/P9-38-restricted-requirement-author-role-profile-declaration.md) |
| P9-39 | Trusted profile-bound planning tools | D | [step](./steps/P9-39-trusted-profile-bound-planning-tools.md) |
| P9-40 | Full P8 trust-path session composition | D | [step](./steps/P9-40-full-p8-trust-path-session-composition.md) |
| P9-41 | Fake-provider requirement proposal through full Workflow boundary | D | [step](./steps/P9-41-fake-provider-requirement-proposal-through-full-workflow-boundary.md) |
| P9-42 | Requirement-agent authority-negative controls | D | [step](./steps/P9-42-requirement-agent-authority-negative-controls.md) |
| P9-43 | Repository-bound progressive requirement-discovery loop | D | [step](./steps/P9-43-repository-bound-progressive-requirement-discovery-loop.md) |
| P9-44 | Phase 09 AgentWorkDefinition amendment and atomic schedule migration | D | [step](./steps/P9-44-phase-09-agentworkdefinition-amendment-and-atomic-schedule-migration.md) |
| P9-45 | Bundled definition contribution, provider adapters, and module admission | D | [step](./steps/P9-45-bundled-definition-contribution-provider-adapters-and-module-admission.md) |
| P9-46 | Tool descriptor prompt-fragment and manifest compatibility | D | [step](./steps/P9-46-tool-descriptor-prompt-fragment-and-manifest-compatibility.md) |
| P9-47 | Generic graph-change journal persistence, emission, and bounded reader | D | [step](./steps/P9-47-generic-graph-change-journal-persistence-emission-and-bounded-reader.md) |
| P9-48 | Definition activation, cursor, disable, and replay/head bootstrap | D | [step](./steps/P9-48-definition-activation-cursor-disable-and-replay-head-bootstrap.md) |
| P9-49 | Journal target discovery, exact Workflow bridge, and atomic readiness commit | D | [step](./steps/P9-49-journal-target-discovery-exact-workflow-bridge-and-atomic-readiness-commit.md) |
| P9-50 | Bounded context adapter and async prompt-factory planner | D | [step](./steps/P9-50-bounded-context-adapter-and-async-prompt-factory-planner.md) |
| P9-51 | SDK final-content capture and normalized structured final-output transport | D | [step](./steps/P9-51-sdk-final-content-capture-and-normalized-structured-final-output-transport.md) |
| P9-52 | Trusted validator/materializer, generic question route, and graph feedback | D | [step](./steps/P9-52-trusted-validator-materializer-generic-question-route-and-graph-feedback.md) |
| P9-53 | Requirement-author single-file migration and compatibility proof | D | [step](./steps/P9-53-requirement-author-single-file-migration-and-compatibility-proof.md) |
| P9-54 | Milestone D promotion gate — trusted requirement-agent entry **(LIVE REQUIRED)** | D | [step](./steps/P9-54-milestone-d-promotion-gate-trusted-requirement-agent-entry.md) |
| P9-55 | Architecture-driver scenario structure | E | [step](./steps/P9-55-architecture-driver-scenario-structure.md) |
| P9-56 | Restricted architecture-proposal role/profile/tools | E | [step](./steps/P9-56-restricted-architecture-proposal-role-profile-tools.md) |
| P9-57 | Architecture decision proposal | E | [step](./steps/P9-57-architecture-decision-proposal.md) |
| P9-58 | Architecture selection/finalization service | E | [step](./steps/P9-58-architecture-selection-finalization-service.md) |
| P9-59 | Product-level architecture-ready evaluator | E | [step](./steps/P9-59-product-level-architecture-ready-evaluator.md) |
| P9-60 | Pre-commit design representation (`design-spec`) decision/schema | E | [step](./steps/P9-60-pre-commit-design-representation-design-spec-decision-schema.md) |
| P9-61 | System context, trust boundary, and data-flow proposal | E | [step](./steps/P9-61-system-context-trust-boundary-and-data-flow-proposal.md) |
| P9-62 | Security, privacy, and operability obligation derivation | E | [step](./steps/P9-62-security-privacy-and-operability-obligation-derivation.md) |
| P9-63 | Nested component responsibility/dependency allocation | E | [step](./steps/P9-63-nested-component-responsibility-dependency-allocation.md) |
| P9-64 | Detailed interface/state/error/failure/observability design | E | [step](./steps/P9-64-detailed-interface-state-error-failure-observability-design.md) |
| P9-65 | Product-level design-strategy-ready evaluator | E | [step](./steps/P9-65-product-level-design-strategy-ready-evaluator.md) |
| P9-66 | Architecture/system-design fixture suite | E | [step](./steps/P9-66-architecture-system-design-fixture-suite.md) |
| P9-67 | Milestone E promotion gate — architecture and product/system design **(LIVE REQUIRED)** | E | [step](./steps/P9-67-milestone-e-promotion-gate-architecture-and-product-system-design.md) |
| P9-68 | Initial test-strategy mapping contract | F | [step](./steps/P9-68-initial-test-strategy-mapping-contract.md) |
| P9-69 | Bounded test-case/test-step proposal/finalization and restricted test-planner path | F | [step](./steps/P9-69-bounded-test-case-test-step-proposal-finalization-and-restricted-test-planner-path.md) |
| P9-70 | Exact P7 traceability materialization/refresh | F | [step](./steps/P9-70-exact-p7-traceability-materialization-refresh.md) |
| P9-71 | Existing P7 policy-aware coverage composition | F | [step](./steps/P9-71-existing-p7-policy-aware-coverage-composition.md) |
| P9-72 | Product-level `test-strategy-linked` evaluator | F | [step](./steps/P9-72-product-level-test-strategy-linked-evaluator.md) |
| P9-73 | Repository-scoped exact work-item materialization | F | [step](./steps/P9-73-repository-scoped-exact-work-item-materialization.md) |
| P9-74 | Existing P7 eligible-scoped-work composition | F | [step](./steps/P9-74-existing-p7-eligible-scoped-work-composition.md) |
| P9-75 | Full product-discovery handoff fixture | F | [step](./steps/P9-75-full-product-discovery-handoff-fixture.md) |
| P9-76 | Milestone F promotion gate — test strategy and P7 scoped-work handoff **(LIVE REQUIRED)** | F | [step](./steps/P9-76-milestone-f-promotion-gate-test-strategy-and-p7-scoped-work-handoff.md) |
| P9-77 | Existing P7 focused decomposer composition | G | [step](./steps/P9-77-existing-p7-focused-decomposer-composition.md) |
| P9-78 | Existing commit-scoped design explorer and P6 readiness composition | G | [step](./steps/P9-78-existing-commit-scoped-design-explorer-and-p6-readiness-composition.md) |
| P9-79 | Full deterministic/fake-provider path through P8 execution boundary | G | [step](./steps/P9-79-full-deterministic-fake-provider-path-through-p8-execution-boundary.md) |
| P9-80 | Milestone G / Phase 09 final promotion gate **(LIVE REQUIRED)** | G | [step](./steps/P9-80-milestone-g-phase-09-final-promotion-gate.md) |

## Preserved deferrals / non-goals

- arbitrary `enqueue(task)` or ungoverned target discovery;
- module-private PostgreSQL DDL or raw DB credentials for agents;
- arbitrary browser/network research unless later governed through explicit source artifacts;
- transcript checkpoint continuation, parent/child-agent orchestration, broad worker fleets, or concurrent repository writers;
- automatic merge/push/deploy;
- agent approval, human-answer authority, risk acceptance, evidence creation, or self-review;
- treating provider/model output as host-observed execution evidence;
- multi-repository execution through the single-repository P8 path without a separate explicit contract.

## Implementation discipline

Each row is intentionally narrow. The implementing agent may split a row into numbered commits (`P9-XX.1`, `P9-XX.2`, ...), but must not merge authority boundaries merely to reduce commit count. Every durable mutation requires canonical idempotency/replay/conflict behavior, exact references, negative-path non-mutation assertions, fresh PostgreSQL/Git fixtures where applicable, teardown/absence proof, and a dedicated executable/static audit owner at the required evidence tier. PostgreSQL evidence must follow the repeated step-file fixture contract: source `.env` with `set -a; . ./.env; set +a`, use the repository bespoke image and unique fixture identity, run `pg_isready` plus `npm run prepare:test-db`, and verify cleanup/absence without touching unrelated containers.


## Sequential implementation-agent handoff protocol

The 80-step ledger is executable as one sequential agent handoff. Each step owns a fresh canonical `.docs/current-task/{todo,notes,review}.md` dossier and follows `.cline/skills/process/SKILL.md` Section 8: inspect prerequisites, create the numbered commit plan before edits, implement/test/commit narrow boundaries, record fresh evidence, and continue to the exact successor only when the current step is proven and unblocked. Completed dossiers are preserved by the step's final Git commit before the successor replaces the active dossier. A recoverable environment/setup failure must be diagnosed and retried before stopping; reaching a commit boundary, a long context, or a single failed command is not a stop condition. PostgreSQL recovery uses image `vector-postgres:pg17-age-1.6.0-pgvector-0.8.2` and the disposable fixture contract above. Only an explicit `STOP_BLOCKED` or `STOP_DEFERRED` record may terminate the sequential handoff; otherwise resolve the checks to `CONTINUE` and open the exact successor.

No more than 10 completed P9 steps may occur since the latest successful full audit. P9-21/P9-64 are planned cadence checkpoints subject to a qualifying intervening full audit. Every milestone promotion gate always requires its own fresh successful `npm run audit:log-all`; D/E/F/G additionally require `npm run audit:log-all --allow-live-agents` with separate live-agent audit scripts/manifest owners. A failed/missing required aggregate or live run blocks continuation.
