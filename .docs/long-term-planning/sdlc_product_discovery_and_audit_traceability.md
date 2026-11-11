# SDLC product discovery, user interaction, and audit traceability

**Date:** 2026-09-15
**Status:** Long-term planning direction from an operational-design discussion. This
document proposes no runtime capability and does not change the authoritative Phase 02,
Phase 06, or Phase 07 delivery contracts.
**Initial scope:** One user owns the full product-idea-to-build lifecycle. Multi-user
membership, delegated authorities, and organization-managed user profiles are explicitly
outside this document's first slice.

## Purpose

The current workflow design is strong once a small, finalized planned commit exists:
Phase 06 can execute it through an isolated runner and independently captured evidence,
while proposed Phase 07 adds bounded readying, human clarification, independent review,
revision, and run-health observability. This document addresses the earlier operational
problem: a person normally begins with a product intention rather than a correctly
bounded work item or planned commit.

For example:

> I want to build an online banking application for a new bank I just opened.

That statement is a product intention. It is not a requirement set, an approved
architecture, a dispatchable work item, or an implementation instruction. The system
must establish scope and requirements before it explores architecture, and must preserve
an exact audit path from each requirement and acceptance criterion to the tests and
evidence relied upon to accept work.

## Current-contract reconciliation

This direction extends, but does not rewrite, existing contracts.

- [Phase 02 coding-agent workflows](../workflows/sdlc/phases/02/agent-workflows.md)
  already order intake, design, test planning, implementation, execution, review, and
  completion. Its test-planning procedure requires `validates` links and reports
  uncovered criteria; execution preserves exact snapshots and immutable outcomes.
- [Phase 02 lifecycle commands](../workflows/sdlc/phases/02/commands.md) already
  distinguish planned tests from execution observations. `sdlc test record` and
  `sdlc build record` record caller-observed outcomes; they do not execute a process or
  turn a passing result into proof automatically.
- The existing Phase 02 `test-case` schema has a test kind, addressable `steps`, scope,
  and automation classification. The `validates` relationship currently connects a
  test case or review to a requirement or decision.
- [Phase 06 planned-commit semantics](../workflows/sdlc/phases/06/domain-model.md)
  already require exact acceptance-criterion and planned-test references. The installed
  planned-commit schema represents these as an exact requirement reference plus
  `criterionId`, and an exact test-case reference plus `stepId`.
- [Phase 07](../workflows/sdlc/phases/07/README.md) remains proposed. It begins with a
  work item and introduces focused decomposer/explorer roles, human unblocking,
  independent review/revision, and observability; it is not presently an intake or
  product-discovery runtime.

The current contracts are a useful foundation, but they do not yet define a progressive
product-intake state machine, an interaction-preferences artifact, a graph-answer policy,
or criterion-level traceability through every test/evidence/review stage. Those are future
design and delivery concerns, not claims about installed behavior.

## Proposed single-user lifecycle

```text
product idea
  → interaction profile
  → progressive requirements and scope discovery
  → requirements-ready gate
  → architecture discovery and decisions
  → architecture-ready gate
  → product-system decomposition
  → system/work design briefs and test strategy
  → recursive work-item decomposition
  → commit-scoped design brief and finalized planned commit
  → Phase 06 isolated implementation, validation, and evidence ingestion
  → Phase 07 independent review and revision
  → accepted work
```

`accepted work` is not a synonym for merged code, a release, deployment, regulatory
approval, or authorization to process customer funds. Automatic merge, push, deploy, and
multi-repository/fleet execution remain outside Phase 07's proposed boundary.

### Transition rules

1. A raw request first creates a **product idea**, not an executable work item.
2. Requirements discovery progressively makes the request testable. It starts at product
   scope and becomes more detailed only as earlier answers make more detail meaningful.
3. Architecture starts only after the scope, known risk domains, requirements, acceptance
   criteria, exclusions, and required human answers are sufficient to make architecture
   choices meaningful.
4. Product systems and work items are decomposed only after relevant architecture
   decisions are settled or explicitly represented as blockers.
5. A work item may produce one or more planned commits only when each commit has one
   coherent change, validation, review, and rollback boundary.
6. Phase 06 starts only from an exact, finalized planned-commit version with an exact
   repository/base snapshot, execution package, declared validation checkpoints, and an
   applicable auto-dispatch policy result.
7. Phase 06 candidate completion remains distinct from semantic acceptance. Proposed
   Phase 07 independently reviews a candidate and decides acceptance or revision.

## Product idea and interaction profile

Future discovery work should introduce a durable `product-idea` representation for a
human's initial outcome request. Existing `feature`, `change-request`, and `work-item`
records remain appropriate after the request is understood; they should not force a vague
product intent to look implementation-ready.

The first system question is a self-declared interaction preference:

> How comfortable are you with software and technical decisions? This changes how I
> explain choices, not the safety, security, compliance, testing, or evidence information
> needed before building.

An `interaction-profile` is a child of one product idea in the initial single-user model.
It may contain, for example:

```text
technicalLevel: guided | product-aware | technical | mixed
plainLanguageFirst: boolean
explainTermsOnFirstUse: boolean
preferredQuestionBatchSize: positive integer
showRecommendationBeforeDetail: boolean
includeTradeoffs: boolean
includeTechnicalDetailOnRequest: boolean
```

The user may revise the profile at any time. The profile records presentation preferences,
not identity assurance, decision authority, competence certification, or a permission to
omit a required control.

### Communication adaptation versus governance

The system can adapt terminology, examples, explanation depth, question grouping, and
the order in which it presents non-blocking details. It cannot use the profile to:

- remove a mandatory product, security, privacy, compliance, operational, or testing
  question;
- treat an inferred preference as a human answer or approval;
- silently choose an architecture, deployment, provider, jurisdiction, or risk posture;
- relax exact-reference, evidence, review, or completion requirements.

For example, the same required deployment decision could be expressed as either:

> **Guided:** Where should people use the first version: only your private team, a
> limited test group, or the public? I can explain the security and cost differences.

or:

> **Technical:** Classify the initial exposure as private, non-production hosted, or
> public production; identify the environment boundary, hosting account, region, network
> exposure, identity boundary, data-residency constraint, and recovery expectations.

Both responses seek the same governed facts. Only their presentation differs.

## Progressive requirements and scope discovery

The discovery agent may formulate questions, summarize known material, and propose
requirements or explicit assumptions. It may not answer a question, accept a requirement,
or turn inferred intent into a human decision. Questions retain rationale, expected answer
format, exact affected artifacts, and the precise gate they block, following the existing
clarification-request discipline.

| Discovery level | Required outcome before progressing | Typical user-facing questions |
| --- | --- | --- |
| Product intention | Preserve the request and interaction profile without inferred commitments. | What outcome do you want to create? Who is it for? |
| Product boundary | State intended users, first value, v1 boundary, exclusions, and success framing. | What must v1 do? What must it explicitly not do? |
| Domain and risk | Identify regulated, financial, safety, privacy, security, or operational consequences. | Is this a prototype or a live service? Will it handle real customer or financial data? |
| Requirements | Create versioned functional, quality, constraint, interface, security, and invariant requirements with acceptance criteria. | What observable result shows this is correct? What must never happen? |
| Requirements readiness | Resolve mandatory scope contradictions, unknowns, owners, and gate-targeted questions. | Which remaining choices must you make before technical design? |

The exact profile selects mandatory questions based on product/domain risk and policy, not
on the user's declared technical level. A high-risk product may remain in requirements
discovery until required human answers are present; it must not become dispatchable merely
because a user asks to proceed.

### Acceptance-criterion identifiers

Every acceptance criterion receives a product-scoped identifier in this exact form:

```text
AC-{monotonic-number-within-product}-{short-description}
```

For example, the first allocated criterion for a product might be
`AC-1-hello-render`; a later criterion might be `AC-2-page-loads-without-error`.
The number is allocated monotonically within the product idea and is never reused,
including after cancellation, rejection, supersession, or deletion of related planning
material. The short description uses concise lower-kebab-case words to aid human routing;
it does not replace the immutable identifier.

An existing criterion keeps its identifier across successor requirement versions while its
meaning remains the same. A materially changed criterion receives a new product-scoped
number and retains an explicit replacement/supersession trace to the prior criterion. This
lets a future audit distinguish evidence for the original condition from evidence for its
replacement rather than treating changed wording as unchanged coverage.

The installed requirement and planned-commit schemas currently permit a broader `AC-*`
pattern and scope a criterion to one requirement. They do not yet enforce product-wide
monotonic allocation, uniqueness, lower-kebab descriptions, or replacement semantics. A
future product-discovery/requirements service and its schema/validator/audit contracts must
enforce this convention before it is represented as runtime behavior.

### Requirements-ready gate

The future requirements-ready gate should report, not conceal:

- the exact product-idea and requirement versions it evaluated;
- stated intended users, product outcomes, v1 boundary, and explicit exclusions;
- each requirement's acceptance criteria and accountable owner;
- architecture-driving quality attributes and constraints;
- risk/domain classifications, assumptions, unresolved questions, and required answer
  authority;
- covered, uncovered, blocked, stale, conflicting, and unverifiable requirements; and
- the next smallest action, such as `answer-question`, `refine-scope`, or
  `begin-architecture`.

It may permit continued drafting with explicitly non-blocking assumptions. It must block
architecture approval or downstream execution when policy identifies an unresolved
required question.

## Graph-grounded answers and human decisions

Before asking the user a question, the system should obtain bounded, authorized context
from the SDLC graph. Existing bounded context, trace, evidence, clarification, and
readiness surfaces provide the conceptual foundation; future implementation must retain
their exact-version, authorization, redaction, and traversal-bound guarantees.

The system must distinguish a question **about known project state** from a question that
asks the user to make a **new choice**.

| Answer state | Meaning | Required response |
| --- | --- | --- |
| `answered-from-graph` | Current, consistent authoritative records answer the question. | Present the answer with exact citations and scope. |
| `partially-answered-from-graph` | Some relevant facts exist, but a material part is absent, incomplete, or stale. | Present known facts and gaps; ask only the smallest needed follow-up. |
| `conflicting-graph-evidence` | Relevant records, decisions, evidence, or versions conflict. | Present the conflict and request resolution; do not select a side silently. |
| `not-answerable-from-graph` | No relevant authorized answer exists. | Explain the missing information and ask a new question. |
| `requires-human-decision` | The user must make a new product, business, risk, or architecture choice. | Offer comprehensible options/trade-offs but require attributed user input. |

Every graph-grounded response must identify its exact source record versions, inclusion
paths/reasons, scope or snapshot when applicable, freshness/applicability status, known
omissions, and uncertainty. A summary of an existing decision is not a new decision; a
retrieved answer is not a human approval; a test observation is not proof merely because
the summary says it passed.

## Architecture after requirements

Architecture discovery begins only from requirements-ready scope. It may produce proposed
architecture, technology, product, security, and process decisions with alternatives,
rationale, consequences, constraints, and exact links to the requirements they address.

The architecture output should include:

- system boundary and major product systems;
- external integration and data boundaries;
- deployment/environment, identity, security, privacy, audit, availability, recovery,
  observability, and operational constraints when applicable;
- explicit dependencies, risks, open questions, and exclusions;
- an architecture-level test strategy; and
- exact requirement/invariant references for every material design decision.

The architecture-ready gate must reject a move to system decomposition if an unresolved
architecture-driving question remains mandatory under the selected policy. It may retain
non-blocking alternatives and uncertainty as explicit planning material.

## Decomposition and design-brief hierarchy

The existing recursive `work-item --decomposes--> work-item` model is suitable for
successive refinement. It should not be the only decomposition layer.

```text
approved architecture
  → product-system slices
  → recursively decomposed work items
  → bounded planned commits
```

### Product-system decomposition

System slices express durable product/architecture boundaries, not commits. A banking
product might eventually include identity and access, account viewing, payments,
core-banking integration, audit/compliance reporting, and platform operations. That list
is illustrative only; it is not a recommended banking architecture or compliance claim.

Each slice should state its addressed requirements/invariants, dependencies, interfaces,
risks, owner, test responsibilities, and explicit exclusions before being decomposed into
work items.

### Recursive work items

A work item is ready to decompose toward planned commits only when it has a coherent
outcome, bounded relevant context, linked requirements/design constraints, intended test
approach, dependencies, and a meaningful rollback/review boundary. Decompose further when
those boundaries are not yet coherent or an item spans unrelated systems, incompatible
validation, independent rollback, excessive context, or unresolved ambiguity.

### Design briefs at three scopes

The current Phase 06 `design-brief` is commit-scoped. Future operational documentation
should distinguish, without prematurely committing to new schemas:

| Scope | Purpose |
| --- | --- |
| Architecture/system | Boundaries, cross-cutting decisions, integrations, quality attributes, risks, and system test strategy. |
| Work item | Local component/interface choices, relevant dependencies, test approach, risks, and unresolved questions. |
| Planned commit | Exact repository/base snapshot, narrow change boundary, required validation checkpoints, rollback, and stop contract. |

A focused decomposer or explorer may propose material at each permitted scope with
provenance and uncertainty. Deterministic policy and required human review remain the
authority for finalization and dispatch.

## Test strategy and regulated audit traceability

### Core requirement

Every test strategy, test case, test step, planned validation checkpoint, execution run,
execution result, evidence evaluation, review, and completion decision must retain direct,
exact references to the acceptance criteria, invariants, and requirements it covers or
relies on.

This is a general audit requirement for regulated or otherwise high-assurance delivery.
It permits an auditor or operator to trace both directions:

```text
requirement / acceptance criterion / invariant
  → planned coverage
  → test case and exact test step
  → planned-commit validation checkpoint
  → execution run and result on an exact snapshot
  → evidence applicability
  → review and completion decision

observed test result
  → exact test/checkpoint
  → exact criterion/invariant/requirement
  → affected work item, planned commit, review, and product-system scope
```

The direct reference is required even when a broader `validates` relationship provides
useful navigation. A test that is merely related to a requirement cannot be represented as
having satisfied a particular acceptance criterion or invariant.

### Minimum traceability tuple

For each claimed coverage or satisfaction relationship, the future contract should retain:

```text
requirement: exact { namespace, logicalId, recordId, version }
acceptanceCriterion: product-scoped AC-{number}-{short-description} ID, when covered
invariant: stable exact invariant ID, when covered
testCase: exact { namespace, logicalId, recordId, version }
testStep: stable nested ID
validationCheckpoint: exact planned-commit/package checkpoint identity
execution: exact run/result identities and command/tool version
snapshot: exact source/configuration/environment snapshot identity
evaluation: applicability/coverage outcome, policy/evaluator version, and reasons
```

Where one test covers several criteria, each criterion has its own explicit mapping. Where
one criterion requires several tests (for example, automated behavior, manual review, and
resilience testing), each contribution is separately mapped. A test result may be relevant
to a criterion without being sufficient to satisfy it; sufficiency is selected by policy
and recorded in the coverage/evaluation outcome.

### Coverage states

Coverage reports must use explicit states rather than infer a green status from a passing
command:

| State | Meaning |
| --- | --- |
| `planned` | A mapped test/checkpoint exists but has not been executed. |
| `executed-pending-evaluation` | A result exists but has not been evaluated for exact applicability/sufficiency. |
| `eligible` | Policy considers the exact result applicable evidence for the exact criterion/invariant. |
| `insufficient` | Relevant evidence exists but does not meet the required coverage, environment, authority, or result threshold. |
| `uncovered` | No planned or executed valid coverage exists. |
| `stale` | The requirement, criterion, test, policy, environment, snapshot, or implementation changed. |
| `conflicting` | Applicable observations/evidence disagree. |
| `waived` | An authorized, time-bounded exception is recorded with rationale and scope. |
| `manual-or-compliance-required` | Policy requires an attributable non-automated verification not yet complete. |
| `unverifiable` | Required identity, provenance, scope, or source material cannot be resolved. |

Neither `planned`, `executed-pending-evaluation`, nor a generic passing result is evidence
of satisfied acceptance criteria.

### Test strategy by lifecycle layer

| Layer | Required testing output |
| --- | --- |
| Requirements | Each acceptance criterion/invariant names required validation types and any explicit non-test verification. |
| Architecture | Test environments, integration contracts, test data, threat/failure posture, observability, and system-level coverage strategy map directly to requirements/invariants. |
| Product system | Test responsibilities and interface/contract coverage are allocated to each system slice. |
| Work item | Concrete test cases, fixtures, test doubles, risk-based coverage, and unresolved test questions are linked to scoped requirements. |
| Planned commit | Executable validation checkpoints map exact test steps to exact criteria/invariants; required coverage omissions block readiness. |
| Execution | The runner captures the actual command/tool, outcome, and exact source/configuration/environment snapshot. |
| Evidence, review, completion | Policy evaluates applicability/sufficiency; review and completion report the criteria relied on and every uncovered, stale, conflicting, waived, or manual-required item. |

The future `test-plan-approve`, implementation-start/readiness, review, and completion
gates should all expose this exact coverage report. A planned commit cannot dispatch when a
required criterion or invariant lacks the policy-required planned coverage. A work item
cannot be accepted when required coverage is uncovered, stale, conflicting, insufficient,
or awaiting required manual/compliance verification.

## Illustrative paths

### Hello world application

1. **Product idea:** “Build a hello world application.”
2. **First question:** User selects a technical interaction level.
3. **Scope discovery:** Determine target platform, intended audience, v1 outcome, and
   whether the request is a demo, exercise, or deployable product.
4. **Requirements:** For a browser example, allocate an exact product-scoped criterion
   such as `AC-1-hello-render`: opening the application displays “Hello, world!” to a
   user.
5. **Architecture:** Select a minimal architecture only after the platform is known.
6. **Work decomposition:** Create bounded work for repository/bootstrap, rendering, and
   validation as appropriate.
7. **Test mapping:** A named test step directly maps to `AC-1-hello-render`; its observed
   result is recorded against the exact application snapshot.
8. **Implementation and review:** A finalized planned commit can enter Phase 06; its
   candidate is independently reviewed in proposed Phase 07.

### Online banking product intention

1. **Product idea:** “Build an online banking application for a new bank.”
2. **First question:** User selects interaction level; the system uses plain language or
   technical detail accordingly.
3. **Requirements discovery:** Before architecture, establish intended users, v1 outcome,
   prototype versus live service, jurisdictions, data categories, money movement scope,
   existing core-banking systems, explicit exclusions, and relevant risk/compliance
   obligations.
4. **Graph consultation:** If the user asks, “What did we decide about data residency?”,
   the system returns a cited current graph answer, a partial/conflicting result, or asks
   for a new human decision. It does not invent an answer.
5. **Architecture:** Only requirements-ready scope can drive deployment, security,
   identity, data, integration, operational, and testing decisions.
6. **System and work decomposition:** System slices and recursively smaller work items
   each carry scope-specific design briefs and test responsibilities.
7. **Audit traceability:** Every requirement and invariant—notably authorization,
   auditability, security, resilience, and regulatory controls where applicable—maps to
   specific planned/executed validation and the evidence/review used to judge it.

This example does not prescribe a banking architecture, certify compliance, or authorize
handling customer funds. It demonstrates why a high-ambiguity, high-impact product request
must not jump directly to architecture or code execution.

## Future delivery implications

Before this direction can become runtime behavior, future work must define and prove:

1. product-idea and interaction-profile vocabulary, lifecycle, versioning, ownership,
   privacy, retention, and single-user binding;
2. product-wide monotonic acceptance-criterion allocation, uniqueness, immutable
   preservation, successor/replacement semantics, and validator/audit enforcement;
3. progressive requirements/scope and architecture gates, including exact required-input
   and stale/invalidation behavior;
4. graph-grounded answer query/response contracts with authorization, bounded retrieval,
   provenance, contradiction, omission, freshness, and non-authority behavior;
5. system-level and work-item-level design/test strategy representation, while retaining
   the existing exact commit-level design-brief/package contract;
6. criterion/invariant-level coverage mappings through test planning, package checkpoints,
   execution ingestion, evidence applicability, review, and completion;
7. policy selection for risk classes, required test types, sufficiency, manual/compliance
   checks, waivers, expiry, and re-evaluation; and
8. strict fixtures that prove both forward and reverse traceability, uncovered/stale/
   conflict/waiver behavior, user-question authority, safe graph answers, rejected-write
   non-persistence, and teardown.

These additions should be delivered through a future reconciled ledger rather than folded
implicitly into the existing Phase 07 rows. Until then, Phase 07 remains correctly scoped
as proposed bounded readying/review/observability work starting from a work item, and
Phase 06 remains correctly scoped as execution of an already-finalized planned commit.
