# Source Review Snapshot

> Non-authoritative planning-analysis source. The handoff contract is `planning.md`, `todo.md`, `decisions.md`, and `steps/`. Historical wording in this snapshot may describe earlier row counts or pre-package actions.

# Phase 09 Planning Review — Audit-Grounded Runtime Reuse, Contract Boundaries, and Commit-Sized Delivery

**Sources reviewed:**

- `.docs/workflows/sdlc/phases/09/planning.md` supplied as the Phase 09 planning memory dump;
- the supplied `.docs` archive, with emphasis on Phase 02, Phase 06, Phase 07, Phase 08, and long-term product-discovery/decomposition material;
- `audit.log` from the 2026-09-22 strict aggregate audit run, used as runtime evidence of what Vector actually implements and proves today.

**Status:** Review proposal only. This document does not approve Phase 09 decisions, change the authoritative Phase 02/06/07/08 contracts, or create a Phase 09 delivery ledger.

---

## 1. Executive assessment

The Phase 09 planning document remains conceptually strong. Its progressive discovery model, authority partition, fail-closed posture, exact-version traceability, use-case catalog, and insistence that agents remain proposal-only are good foundations.

The audit materially changes several recommendations from the first review, however. Vector already has more generic lifecycle and SDLC infrastructure than the first review credited:

- immutable successor record versions with atomic optimistic concurrency;
- core-owned atomic mutation plans with durable replay/idempotency receipts;
- exact-version relationship endpoints and governed relationship definitions;
- temporal relationship carry policies (`always`, `untilInvalidated`, `revalidate`, `recompute`, `never`);
- deterministic readiness providers with exact input digests, dirty-target discovery, stale results, and durable projections;
- Phase 07 eligible-scoped-work, exact traceability, authorized graph-answer, and coverage providers;
- Phase 08 profile/worker/claim/manifest/tool/session/wait/clarification/successor contracts.

Therefore Phase 09 should **extend existing schemas, relationship policies, readiness seams, and Workflow composition before inventing new infrastructure**. In particular, the first review's proposal for a new generalized dependency/invalidation engine was too broad. Phase 09 does need explicit dependency semantics for its new artifacts, but it should express them through existing exact input references, relationship-definition carry policies, readiness dirty-target notifications, and successor/version lifecycle.

The second major correction concerns the downstream boundary. Phase 07 explicitly says it consumes an already scoped work item only after upstream product discovery has made requirements, scope, applicable architecture, and initial test strategy ready. Its existing focused decomposer then proposes planned-commit successors and execution-package drafts. Phase 09 should therefore normally **produce the upstream product-discovery artifacts and eligible scoped work, then compose Phase 07**, not create a parallel work-package/planned-commit decomposition subsystem.

The third major correction is the repository boundary. The generic `WorkflowTarget` contract and the audited Phase 08 clarification target carry an exact `repositoryScope`. Deterministic product discovery records can exist before a repository is known, but the current Workflow-managed agent/clarification machinery is repository-scoped. Phase 09 must explicitly decide whether its first agentic slice begins only after repository binding or whether a separate generic Workflow contract extension will add a non-repository planning scope. That is an architectural decision, not an implementation detail.

Finally, the supplied audit run is highly useful but not a clean Phase 08 live-provider promotion proof. It ran with provider-live execution disabled and finished with **88 passed, 0 failed, 3 blocked** audits. The blocked audits are the JavaScript live/durable real-agent proof, the Phase 08 final gate that depends on independent JavaScript/Python live evidence, and the Python live/durable proof. Phase 09 must preserve this evidence honesty: provider-free or fake-SDK proofs may establish deterministic composition, but a live-provider promotion claim requires separately captured live evidence.

### Recommended planning rule

Use the following default for the eventual Phase 09 ledger:

> **One row = one new semantic/runtime seam, one named owner, one strict executable proof, and one commit.**

A row may contain the design, implementation, focused tests, audit fixture, and commit for that seam. It should not normally introduce a schema family, persistence service, policy evaluator, agent profile, tool surface, invalidation mechanism, and end-to-end fixture at once.

---

## 2. What the supplied audit actually proves

The aggregate audit is not merely regression output; it is the best current source for deciding what Phase 09 must reuse rather than rebuild.

### 2.1 Evidence posture of the run

`audit.log` records a strict manifest of 91 audits with provider-live execution disabled. The suite covers generic record/version behavior, relationship governance, schema lifecycle, mutation plans, the SDLC module, Phase 06 readiness/execution foundations, Phase 07 upstream/readiness contracts, Phase 08 agent/clarification/execution contracts, and temporal lifecycle behavior.

At aggregate completion the run reports:

```text
Total: 91; passed: 88; failed: 0; blocked: 3; overall exit: 1.
```

The three blocked audits are explicitly live-provider evidence gaps, not deterministic contract failures. This distinction should be carried into all Phase 09 audit-matrix language.

### 2.2 Generic versioning and concurrency are already infrastructure

The concurrent-writer audit proves:

- concurrent non-CAS updates serialize into immutable versions;
- exactly one version remains current;
- same-version compare-and-swap races produce exactly one winner and one conflict;
- optimistic concurrency is atomic;
- fixtures tear down cleanly.

**Phase 09 implication:** a product-scoped acceptance-criterion allocator or other monotonic lifecycle service should use the existing generic record/version/CAS machinery. It should not introduce a private locking table or module-owned transaction mechanism merely to allocate identifiers.

### 2.3 Core already owns atomic multi-operation mutation

The mutation-plan contract proves deterministic alias prevalidation, composition of generic record/relationship/assertion operations in a single core unit of work, and rollback when a later stage fails. Separate persistence evidence proves durable append-only mutation-plan idempotency receipts.

**Phase 09 implication:** multi-record product-discovery operations should compile to generic mutation plans whenever atomic creation of records and exact relationships is required. The SDLC module should not acquire direct PostgreSQL transaction handles or module-owned DDL.

This is especially relevant to operations such as:

```text
allocate criterion identity
+ create exact requirement successor
+ create/update product containment/decomposition links
+ persist source/idempotency receipt
```

The operation may be semantically Phase 09, but its atomicity remains core-owned.

### 2.4 Relationship lifecycle is already policy-governed

The installed SDLC module already registers relationship definitions including `contains`, `decomposes`, `constrains`, `clarifies`, `resolvedBy`, `supersedes`, `contradicts`, `invalidatedBy`, `dependsOn`, and others. Relationship definitions declare endpoint logical-type allowlists, category, cardinality, cross-namespace behavior, and temporal carry policy.

The temporal audit separately proves lifecycle behavior for carry policies across record-version transitions, append-only temporal correction, rebuildable projections, exact historical endpoint behavior, and atomic transition failure.

**Phase 09 implication:** do not create a second dependency graph/invalidation persistence engine. Instead, for every Phase 09 artifact or relationship decide:

1. whether the dependency is represented as an exact cited input, a governed relationship, or both;
2. which existing predicate is semantically correct;
3. whether its endpoint type allowlists already permit the new logical type;
4. which carry policy is correct across source/target successors;
5. which readiness provider should report the dependent target dirty when an exact input changes.

A final Phase 09 change-impact fixture should prove this composition end to end. It should not be the first implementation of invalidation.

### 2.5 Existing relationship predicates cannot be reused by name alone

The audit exposes several endpoint constraints that matter directly to Phase 09 schema design:

- `supersedes` currently permits requirement, decision, and relationship-assertion endpoints and uses `carryPolicy: never`;
- `resolvedBy` currently maps `clarification-request` to decision, requirement, or external-reference and uses `revalidate`;
- `contradicts` is currently an **evidentiary** relation from evidence/execution-result/review to requirement/decision; it is not a generic planning-input contradiction relation;
- `derivedFrom` is currently limited to code/evidence-related types;
- `dependsOn` permits component/code-artifact/repository sources and component/external-dependency/repository targets;
- `contains` permits repository/feature/namespace sources and includes feature, requirement, decision, change-request, work-item, test-case, component, and other targets;
- `decomposes` already supports feature/requirement/work-item decomposition into requirement/work-item and is acyclic;
- `constrains` already supports requirement/decision constraints over many SDLC types.

**Phase 09 implication:** adding a new logical type can require a relationship-definition compatibility step even when a semantically similar predicate already exists. For example, a new `planning-issue` type cannot simply use the existing `contradicts` predicate without deliberately changing that predicate's endpoint contract or defining a different relation.

### 2.6 Existing readiness invalidation already proves the important behavior

The Phase 06 and Phase 07 audits prove exact-input freshness semantics:

- a changed cited input marks only dependent targets dirty;
- reevaluation returns `stale` for the old exact target;
- stale targets leave the active queue;
- successor exact target versions retain separate immutable historical projections;
- missing, incompatible, unauthorized, stale, or unanswered-child inputs fail closed.

**Phase 09 implication:** the correct design problem is not “build invalidation.” It is “make Phase 09 artifacts participate correctly in the existing exact-input/readiness model.”

### 2.7 Phase 07 graph-answer is narrower than the first review described

The audited `sdlc.authorized-graph-answer` provider returns bounded same-namespace current graph context with exact sources/provenance. In the supplied audit its provider state is demonstrated as `answered` or `unavailable`, and it explicitly declares itself non-authoritative.

The first review incorrectly wrote the graph step as if P7 directly returned:

```text
answered / partial / conflicting / unavailable / requires-human-decision
```

That overstates the provider contract.

**Correct Phase 09 composition:** 

```text
candidate ambiguity
  -> P7 bounded authorized graph-answer
       -> answered | unavailable          # provider contract proven today
  -> Phase 09 sufficiency/conflict analysis over the exact returned sources
       -> sufficient-known-fact
        | partial-context
        | conflicting-context
        | no-usable-context
        | new-human-decision-required
  -> deterministic disposition
  -> clarification only when policy selects human input
```

The classifier after graph retrieval is Phase 09 behavior; it must not be falsely attributed to P7.

### 2.8 Existing coverage evaluator states should be reused exactly

The P7 coverage audit already defines fail-closed states including `complete`, `conflicting`, `insufficient`, `unverifiable`, and `manual-required`, with stale/conflicting mappings requiring refresh of exact inputs.

**Phase 09 implication:** test-strategy readiness should compose this provider and preserve its result vocabulary rather than inventing a second “coverage sufficient” engine.

### 2.9 Clarification records are already much richer than the first review assumed

The installed `clarification-request` schema already supports:

- stable `questionId`;
- question text and rationale;
- required/optional state;
- `answerFormat` including structured choices/boolean/free text;
- exact `affectedRefs`;
- explicit `blocksGates`;
- independently attributable answer state;
- multiple questions in one request;
- partial-answer lifecycle;
- a namespaced extension map used for Workflow-specific target/readiness metadata.

The first review's suggestion to define a new question schema was therefore wrong.

**Phase 09 implication:** reuse `clarification-request`. If Phase 09 needs semantic equivalence across differently worded questions, add a namespaced semantic-key extension or a companion deterministic index/service. Do not create another durable question family.

### 2.10 The audited Phase 08 clarification/execution path is repository-scoped

The Phase 08 clarification target resolves a `WorkflowTarget` that includes exact `repositoryScope` and an execution requirement containing role/profile/capability information. The Phase 06 generic `WorkflowTarget` contract in the archive likewise requires repository plus branch.

This produces a real design boundary:

```text
repo-less product discovery records        possible
repo-less deterministic human decisions   possible
existing Workflow-managed agent target     repository-scoped
```

The first review recommended allowing product/requirements/architecture to exist without a repository. That remains sound for records and deterministic policy, but it cannot be assumed that the existing P8 agent orchestration will operate repo-less.

The lowest-risk first slice is therefore:

> **Allow repo-less deterministic product discovery, but require an exact repository/branch binding before a Phase 09 planning agent is dispatched through existing Workflow/P8 machinery.**

If product-discovery agents must operate before any repository exists, that should be a separately approved **generic Workflow scope-contract extension**, with its own core design and audits. It should not be hidden inside an SDLC Phase 09 step.

### 2.11 Existing `design-brief` is not a product/system design record

The audited schema for `design-brief` is explicitly commit-scoped. It requires exact:

- `plannedCommit`;
- `repository`;
- `baseSnapshot`;
- findings;
- validation plan.

Its optional readiness projection is also repository/branch scoped.

The first review's suggestion that Phase 09 might “evolve `design-brief`” into a broad system/component artifact should be tightened substantially.

**Recommendation:** preserve existing `design-brief` as the Phase 06/07 commit-scoped contract. If Phase 09 needs durable architecture/system/component design before a planned commit exists, introduce one deliberate pre-commit design artifact (for example `design-spec`, naming still open) rather than overloading `design-brief`. Later composition can synthesize the existing commit-scoped design brief from current system design + exact repository/base + planned commit.

### 2.12 Existing `requirement.readiness` is also repository-scoped

The audited requirement schema supports typed requirements and addressable acceptance criteria, but its optional readiness object requires owner plus exact repository/branch scope.

**Phase 09 implication:** a repo-less “requirements-ready” state should not be smuggled into the existing repository-scoped readiness field. Phase 09 needs either:

- a separate product-discovery readiness receipt/evaluation record that cites exact product artifacts; or
- a deliberately extended generic readiness representation whose scope model is approved separately.

Once a repository is bound, Phase 09 can project finalized exact requirements into the repository-scoped readiness inputs consumed by P7.

### 2.13 Phase 07, not Phase 09, already owns focused planned-commit decomposition

The Phase 07 documentation is explicit:

```text
upstream product discovery
  -> eligible scoped work item
  -> focused decomposition proposal
  -> commit-scoped design exploration
  -> clarification as needed
  -> finalized planned commit
  -> Phase 06/P8 execution path
```

P7-08's focused decomposer already proposes coherent planned-commit successors and execution-package drafts while preserving exact requirement/criterion/invariant/test mappings. P7-09 already owns commit-scoped design exploration.

**Phase 09 implication:** Phase 09 may need to create the product/system-level scoped work item and ensure it has exact requirements, architecture, and initial test strategy. It should then compose or, if necessary, narrowly extend P7-08/P7-09 rather than introduce `P9 work packages`, a second decomposer, or a second planned-commit synthesis authority.

---

## 3. Corrections to the first review

The following table records where the initial `phase09_planning_review.md` should be corrected rather than merely expanded.

| First-review recommendation | Audit-grounded correction |
| --- | --- |
| Introduce an early generalized dependency/invalidation contract/engine | Reuse exact cited inputs, readiness dirty-target notifications, exact relationship endpoints, and temporal carry policies. Add only Phase 09-specific dependency declarations/relationship definitions. |
| Add new durable `product-intention` and `product-boundary` types by default | Make representation reuse-first. Existing `feature` is already used for product/scope in P8 intake and can contain requirements; raw command/source provenance is already a pattern. Add a new type only after an explicit gap analysis. |
| Potentially evolve `design-brief` for system/component design | Preserve `design-brief` as commit/repository/base-snapshot scoped. Prefer a new pre-commit design artifact if durable system design is required. |
| Define a new question schema/identity | Reuse `clarification-request.questionId`, formats, affected refs, blocked gates, and partial answers. Add only a semantic-equivalence key if required. |
| Treat P7 graph-answer as returning partial/conflicting/requires-human-decision states | P7 audit proves `answered` / `unavailable` bounded non-authoritative graph context. Phase 09 performs a separate sufficiency/conflict/disposition step. |
| Create a Phase 09 work-package/planned-commit decomposition sequence | P7 already owns focused decomposition into planned-commit successors. Phase 09 should produce eligible scoped work and compose P7. |
| Allow agentic product discovery before repository binding without qualification | Existing Workflow targets are repository-scoped. Keep repo-less discovery deterministic/human-only initially, or explicitly extend generic Workflow scope. |
| Treat Phase 08 real-agent path as fully proven by the supplied audit | Deterministic/operational P8 contracts are extensively proven, but this aggregate run blocks live JS/Python provider evidence and the P8 promotion gate. |
| Product-scoped criterion allocator may need private concurrency machinery | Use generic immutable record versions, atomic CAS, and core mutation plans/idempotency receipts. |
| New Phase 09 logical types can use existing relationship predicates naturally | Endpoint logical-type allowlists and carry policies must be reconciled explicitly for every new type. |

---

## 4. Phase 09 implementation laws derived from the runtime

These should be promoted into `planning.md` or the later Phase 09 decisions package before step files are generated.

### 4.1 No module-owned DDL or transaction boundary

Phase 09 data lives in normal Vector records/relationships/assertions and module-installed schema/relationship definitions. The SDLC module compiles semantic mutations; generic core owns persistence and atomic transaction execution.

### 4.2 Use immutable successors, never in-place semantic mutation

A changed product boundary, requirement, decision, design spec, or planning issue creates a successor record version through the normal record lifecycle. System lineage remains protected; Phase 09 must not fabricate lineage edges.

### 4.3 Use CAS for contested current-state transitions

Where two operators/agents can race to update a current Phase 09 logical record, the write path should use existing `if-version`/CAS semantics or an equivalent core façade. “Last writer wins” is inappropriate for finalization, answer application, criterion allocation, or architecture selection.

### 4.4 Use core mutation plans for atomic semantic operations

If one domain operation creates multiple records/relationships, build a deterministic mutation plan with aliases and a source idempotency key. Exact replay returns the prior receipt; conflicting content for the same key fails without mutation.

### 4.5 Relationship semantics are definition-driven

Every new relationship use must state:

- predicate;
- source/target logical types;
- category;
- carry policy;
- cardinality/acyclic policy where applicable;
- whether an existing definition already supports the endpoints;
- required compatibility migration/definition update if not.

### 4.6 Readiness is evaluation, not authority

A requirements-ready, architecture-ready, test-strategy-linked, or eligible-scoped-work receipt establishes only that its declared deterministic gate passed for exact inputs. It does not approve risk, answer a human question, grant execution, or constitute implementation evidence.

### 4.7 Agent output remains a proposal even when structurally valid

Schema-valid model output is not a requirement, decision, architecture choice, human answer, acceptance proof, or execution evidence until the appropriate deterministic/human finalization contract applies it.

### 4.8 Evidence states must distinguish PASS, BLOCKED, and NOT PROVEN

Phase 09 audit scripts should preserve the evidence discipline demonstrated by the aggregate run. A provider-free preflight is not converted into a live-provider PASS. A promotion gate depending on missing live evidence must remain blocked.

---

## 5. Reuse-first representation review

The planning document's artifact table should remain conceptual until each item is mapped to an existing or intentionally new runtime representation.

### 5.1 Proposed representation matrix

| Product-discovery concept | Audit-grounded first choice | Rationale / caution |
| --- | --- | --- |
| Raw human product idea / intention | **Reuse the established exact command/source-provenance pattern first; representation decision still open** | P8 intake already persists exact human command provenance with source idempotency. A new `product-intention` type is not yet justified solely by the concept name. |
| Product / v1 boundary | **Strong reuse candidate: `feature` + Phase 09 structured extension or compatible schema evolution** | P8 already uses `feature` for product and scope; `contains` and `decomposes` support feature→requirement/work-item structure. Existing base feature fields are sparse, so first-class boundary fields may justify a compatible schema update rather than opaque extensions. |
| Interaction profile | **New Phase 09 record likely justified**, distinct from Workflow execution profile | It is user interaction/presentation preference, not agent execution capability. It should not be conflated with P8 profile declarations. |
| Requirement | **Reuse `requirement`** | Existing typed kinds, acceptance criteria, invariants, exact versioning, and P7 traceability already exist. Repo-less readiness must not misuse the repository-scoped readiness subobject. |
| Acceptance criterion | **Nested under requirement; add a product-scoped allocator service/state** | P7 explicitly refuses to allocate IDs. Allocator concurrency should use generic CAS/mutation-plan infrastructure. |
| Assumption / ambiguity / contradiction | **One new planning-issue family remains plausible**, but relationship design must be explicit | Existing `contradicts` is evidence-oriented and cannot simply represent product-input contradictions. An alternative is a Phase 09 extension on feature/requirement plus clarification links; choose deliberately. |
| Risk/domain classification | **Prefer exact structured classification on product/boundary or a dedicated evaluation receipt before a new artifact family** | The key need is a deterministic gate input with provenance/policy version. Avoid creating an entire artifact type unless independent lifecycle/ownership demands it. |
| Architecture driver | **Prefer structured driver scenarios embedded in/linked to architecture decision context for first slice** | Existing `decision` supports architecture/technology kinds, alternatives, consequences, status, and extensions. Make driver identity first-class only if independent reuse/versioning is needed. |
| Architecture option / decision | **Reuse `decision`** | Existing alternatives/consequences already fit the trade-off model. Do not add a durable option type initially. |
| Product/system/component design | **New pre-commit `design-spec` family recommended if durable design is required** | Existing `design-brief` is planned-commit/repository/base-snapshot scoped and should remain so. Keep nested components/interfaces addressable within `design-spec` initially unless first-class component lifecycle is needed. |
| Component | **Prefer nested addressable component entries in `design-spec` initially** | Relationship vocabulary mentions `component`, but the audited installed schema set contains no `component` record schema. Creating first-class components therefore expands more runtime surface than the current planning text suggests. |
| Test strategy | **Prefer exact mappings + existing `test-case` + P7 coverage, with a small readiness/evaluation receipt** | Avoid a duplicate test evidence/coverage engine. |
| Scoped work / “work package” | **Reuse `work-item`** | P7 already consumes a scoped work item and P7-08 decomposes it. Avoid a `work-package` synonym. |
| Planned commit | **Reuse existing `planned-commit` through P7/P6** | Phase 09 should not own a second planned-commit contract or readiness evaluator. |
| Human question | **Reuse `clarification-request`** | Already supports batching, formats, affected refs, blocked gates, attribution, and partial answers. |

### 5.2 Product boundary: `feature` deserves a formal reuse decision

The first review too quickly proposed a new product-boundary record. The audit shows that P8 bounded intake already uses `feature` for both `input-product` and `input-scope`, while SDLC relationship definitions already allow:

```text
feature --contains--> requirement / decision / work-item / test-case / ...
feature --decomposes--> requirement / work-item
```

That makes `feature` the strongest existing candidate for Phase 09's product/v1 boundary.

The open question is whether its current schema is sufficiently expressive. Today it primarily carries status, owner, narrative scope, priority, and extensions. Phase 09 wants intended users, desired outcome, v1 inclusions/exclusions, repository disposition, and authority. The decision should compare:

1. compatible evolution of `feature` with optional structured boundary fields;
2. a namespaced Phase 09 extension object on `feature`;
3. a genuinely new `product-boundary` type.

Option 1 is attractive if these fields are expected to become stable SDLC vocabulary rather than one phase's private metadata.

### 5.3 Preserve `design-brief` compatibility

Do **not** broaden the existing `design-brief` schema casually. Its current required fields encode a strong semantic promise: one exact planned-commit investigation against one exact repository/base snapshot.

A clean split is:

```text
Phase 09 pre-commit design-spec
  - system/context/component/interface/failure/security/privacy/ops design
  - exact requirement/decision sources
  - no planned-commit implication

P7/P6 existing design-brief
  - one exact planned commit
  - exact repository/base snapshot
  - bounded findings + validation plan
```

This preserves downstream compatibility and makes scope clear to agents.

---

## 6. Invalidation and freshness model — revised

The Phase 09 planning document is right that stale upstream versions must invalidate only dependent downstream work. The correction is about implementation ownership.

### 6.1 Do not build a new invalidation engine

Use three existing mechanisms together:

1. **Exact input references** in readiness/evaluation receipts and derived records.
2. **Governed relationships with carry policies** for semantic structure that must survive or be revalidated across successors.
3. **Provider dirty-target discovery + durable readiness projection reconciliation** for dispatch/readiness state.

Phase 09 should add a static dependency/carry-policy matrix, not a new persistence engine.

### 6.2 Dependency matrix to add to Phase 09 design

For every derived artifact/gate define:

| Derived object | Exact semantic inputs | Relationships | Successor behavior | Readiness notification |
| --- | --- | --- | --- | --- |
| Requirement draft/final | exact product boundary + source/assumption refs | feature→requirement decomposition/containment | re-evaluate on boundary successor | requirements-ready target dirty |
| Risk evaluation | exact boundary + relevant requirements + policy | probably exact refs; relation optional | recompute/re-evaluate | requirements/architecture target dirty |
| Architecture decision | exact requirements/risk + driver scenarios | `constrains`, decision refs | old decision remains history; dependent design stale | architecture-ready target dirty |
| Design spec | exact requirements + decisions + obligations | explicit source refs; new relation only if needed | successor design required for material upstream change | design/test target dirty |
| Test strategy | exact criterion/invariant + design/security obligations | traceability-map/test-case | exact old mapping becomes stale on requirement successor even if criterion ID is retained | test-strategy target dirty |
| Scoped work item | exact readiness receipts + current product/design/test refs | `decomposes`, `contains`, `clarifies` | old eligibility projection stale | existing P7 provider/projection |

### 6.3 Presentation-only interaction profile

The first review's intuition remains valid but should be expressed through **absence of semantic dependency edges**, not a new dependency class in core.

Changing “explain in concise technical language” to “explain progressively with more background” should affect future prompt/context rendering and perhaps open question presentation. It should not become an exact semantic input of requirements/architecture/design unless the product itself explicitly incorporates that preference.

---

## 7. Readiness model — split pre-repository discovery from repository-bound Workflow

The original planning document uses readiness terminology at multiple levels. The audit shows these need sharper scope distinctions.

### 7.1 Phase 09 product-discovery evaluations

Before a repository exists, Phase 09 can evaluate exact product-level artifacts through read-only deterministic providers/receipts such as:

```text
product-boundary-ready
requirements-ready
architecture-ready
design-strategy-ready
test-strategy-linked
```

These are **product-discovery evaluations**, not Workflow dispatch readiness. They cite exact input versions, policy/evaluator versions, input digests, ordered reasons, and state. They may block later materialization but they do not create a Workflow queue entry by themselves.

### 7.2 Repository binding materializes P7-compatible scoped work

Once an exact repository and branch are known, Phase 09 should materialize or update an exact `work-item` whose upstream gate inputs are compatible with `sdlc.eligible-scoped-work`.

Recommended boundary:

```text
repo-less product discovery
  -> boundary / requirements / architecture / system design / initial test strategy
  -> product-level exact readiness evaluations

repository + branch bound
  -> project current exact artifacts into P7-compatible requirement/design/test inputs
  -> exact scoped work-item with gate refs
  -> existing sdlc.eligible-scoped-work
  -> existing P7 focused decomposer
  -> existing P7 commit-scoped design explorer as needed
  -> finalized planned commit
  -> existing P6 readiness/projection
  -> existing P8 execution path
```

This reconciles Phase 09's product-discovery vision with the actual repository-scoped Workflow contract.

### 7.3 Do not add Phase 09 `planned-commit-ready`

The planning document should remove any implication that Phase 09 owns another planned-commit readiness authority. P6 remains authoritative for planned-commit readiness and queue semantics.

---

## 8. Acceptance-criterion identity — keep, but implement on existing primitives

The first review was correct that criterion allocation deserves its own mini-sequence. The audit sharpens how it should be implemented.

### 8.1 Required semantics

The allocator should guarantee:

- product-scoped monotonic IDs;
- no number reuse after deletion/supersession;
- exact retry replay for the same source idempotency key/content;
- non-mutating conflict for same key/different canonical content;
- concurrent allocation cannot produce duplicate IDs;
- a requirement successor may retain an existing criterion ID only under an explicit correspondence rule;
- semantic criterion change allocates a new ID and does not silently transfer evidence.

### 8.2 Runtime implementation recommendation

Prefer one small allocator state record per product boundary, versioned through generic CAS. Allocation + requirement creation should be performed atomically through a core mutation plan where possible.

The audit also exposes a schema detail the initial review missed: an acceptance-criterion item is currently a closed object containing only `id`, `statement`, and optional `status`. There is no nested extension or `supersedes` field. Therefore the planning text must not casually require an “explicit criterion supersession link” without choosing its representation. The two clean options are:

1. a backward-compatible requirement-schema evolution adding optional criterion predecessor/supersession metadata; or
2. a separate product-scoped criterion registry/allocator record that tracks allocated IDs and predecessor identity while the requirement continues to embed only the current `id` and statement.

The second option keeps the requirement schema smaller; the first makes the successor relation visible at the point of use. This should be a closed Phase 09 decision before P9-15 implementation.

Pseudo-contract:

```text
allocator logical id: criterion-allocator:<product logical id>
current payload:
  nextNumber: N
  allocationPolicyVersion: ...

allocate(expectedVersion, canonicalRequest, sourceIdempotencyKey)
  -> CAS allocator N -> N+1
  -> construct AC-N-short-description
  -> atomically persist requirement/criterion + related links + receipt
```

The implementation does not need a PostgreSQL sequence/table owned by the SDLC module.

### 8.3 Exact traceability consequence

P7 exact traceability proves that when an exact requirement version changes, the old mapping is stale. Therefore **retaining the same criterion ID across a requirement successor does not make existing traceability/evidence current**. The mapping must be refreshed against the new exact requirement version.

That rule should be added explicitly to Phase 09 UC coverage.

---

## 9. Ambiguity, graph context, and human questions — corrected composition

### 9.1 Reuse the existing clarification record

Do not create a new question artifact. Phase 09 should generate/update existing `clarification-request` records through normal mutation façades.

### 9.2 Add only semantic equivalence when needed

`questionId` already supplies stable identity **inside** a clarification request. Phase 09's new problem is detecting that two differently worded generated questions ask for the same unresolved decision.

Add a canonical semantic key such as:

```text
issue kind
+ canonical decision target / requested field
+ exact affected logical identities/versions as policy defines
+ answer domain / choice set
+ governing question-policy version
```

Store it in a namespaced extension or a deterministic companion index/service. Do not use generated prose as the deduplication key.

### 9.3 Correct graph-before-ask pipeline

```text
issue / candidate question
  -> call existing bounded P7 graph-answer
  -> if unavailable: continue with no graph fact
  -> if answered: inspect exact cited sources
  -> Phase 09 classifies context as:
       sufficient-current-fact
       partial
       conflicting
       irrelevant/insufficient
       human-decision-not-fact
  -> deterministic disposition:
       apply explicit policy default
       request bounded more-analysis
       ask human
       block
       reject
```

The graph result never becomes human authority.

### 9.4 Human answer application

The P8 audit already proves durable human attribution, stale-reference rejection, wrong-human rejection, agent-answer rejection, successor creation, wait satisfaction, bounded reconciliation, and idempotent replay for its clarification path.

Phase 09 should distinguish:

- **structured answer with declared deterministic application** — may create a bounded exact successor through normal mutation/finalization policy;
- **free-text answer** — persist the human answer, then create an interpretation proposal. Do not silently turn model interpretation into product truth.

---

## 10. Agent integration — use the full existing P8 trust path

A Phase 09 “agent role” is not just a model call.

Operational proof should flow through the existing mechanisms:

```text
registered Workflow target/provider
  -> deterministic readiness outcome
  -> capability-matched worker claim
  -> exact profile declaration
  -> attempt-bound manifest
  -> bounded/redacted context
  -> profile-bound trusted tool descriptors
  -> restricted Cline/session adapter
  -> proposal only
  -> host/service validation and persistence
```

A fake-SDK unit test that invokes a proposal function directly is useful but does **not** prove the operational trust boundary.

### 10.1 Repository-scope decision comes before agent steps

Before any Phase 09 planning-agent row, close one of these options:

**Option A — recommended first slice:** repo-less product discovery is deterministic/human-driven; an exact repository+branch is required before dispatching Phase 09 agents through current Workflow.

**Option B — larger architecture change:** extend generic Workflow targets with a new non-repository planning scope. This must be designed and audited as a generic Workflow change before SDLC consumes it.

Do not fake a repository merely to satisfy the current target schema.

### 10.2 Live-provider proof remains separate

The audit run proves broad P8 deterministic contracts but blocks its live-provider promotion proofs because live execution was disabled. Phase 09 should use at least three evidence tiers for every model-assisted role:

1. deterministic/unit/schema proof;
2. fake-provider/full Workflow composition proof;
3. separately enabled live-provider proof.

The final gate should never infer tier 3 from tiers 1–2.

---

## 11. Security/privacy/operability and test planning remain explicit Phase 09 work

This part of the first review remains important. These responsibilities should not disappear inside a single “detailed design” row.

However, Phase 09 should preferentially represent them as **requirements, decisions, design-spec obligations, test cases, and traceability mappings using existing contracts**, rather than inventing separate security/privacy artifact systems.

Recommended sequence:

```text
product/risk facts
  -> security/privacy/operability requirement proposals
  -> authorized/finalized exact requirements
  -> architecture/design obligations
  -> planned test cases/steps
  -> exact traceability maps
  -> existing P7 coverage evaluation
  -> Phase 09 test-strategy-linked receipt
```

No listing of a control, framework section, or model claim constitutes verification evidence.

---

## 12. Revised candidate delivery sequence

The earlier 62-row proposal remains directionally useful on granularity but contained several wrong ownership assumptions. The sequence below is revised around actual runtime seams.

It intentionally has **70 candidate commits**. The number is not sacred; it is an upper-bound decomposition chosen to bias implementation toward completeness. Adjacent rows may be merged only after the contract review shows that they truly share one semantic seam and one strict proof owner.


### Milestone promotion-gate contract

Every milestone ends with an **evidence/promotion step**. These gate rows follow the established Phase 06–08 pattern: they do not implement missing runtime behavior. They review the milestone's commits for completeness/correctness, publish or refresh the milestone portion of the Phase 09 audit matrix and central audit-manifest ownership, run operator-facing audits that demonstrate the actual CLI behavior and invariants, prove fixture teardown/absence, and record an evidence-only promotion or deferral decision. Any discovered behavioral gap is reopened in its earliest owning implementation row and invalidates affected evidence until rerun.

For every milestone gate:

1. every material invariant and use case in the milestone must have a dedicated executable/static owner at the correct evidence tier; aggregate success cannot substitute for an unowned claim;
2. operator audits must exercise the **real user-facing CLI/public command surface** introduced or consumed by the milestone and log safe inputs, normalized outputs/errors, exact exit status, durable before/after state, negative-path non-mutation, and teardown/absence where applicable;
   if the implementation does not expose enough operator-facing CLI/public behavior to demonstrate a claimed milestone invariant, the gate fails and reopens the earliest owning implementation step; the gate must not add a test-only command solely to manufacture evidence;
3. `npm run audit:log-all` is the provider-free baseline and must run deterministic, PostgreSQL/Git, fake-provider/mock-agent, schema/catalog/help, matrix/manifest, and regression owners without contacting a live provider;
4. when a milestone is marked **live-agent required**, each declared mock-agent audit and the required live-agent audit are **separate scripts/manifest entries**. A mock script never becomes live when a flag is present. The required live script is selected only by `npm run audit:log-all --allow-live-agents` and records provider/model/profile/configuration provenance without exposing secrets;
5. a provider-free run may truthfully report a live-required milestone as `BLOCKED`/`NOT PROVEN` on live evidence while still proving every non-live invariant. It must not convert missing live evidence into `PASS`; and
6. promotion evidence must be fresh after the last relevant runtime/schema/audit change. The gate commit is evidence/documentation/matrix/manifest work only.

Live-agent requirement by milestone is intentionally asymmetric: **A, B, and C are provider-free; D requires a live requirement-author proof; E requires a live architecture-proposal proof; F requires a live test-planner/test-generation proof; G requires a live end-to-end planning/decomposition handoff proof.** Mock/fake-provider ownership is milestone-specific: it remains required where the applicable milestone definition declares it, while P9-76 does not require a dedicated mock test-planner owner.

### Milestone A — decisions, runtime reconciliation, and deterministic product intake

| Candidate | Single owning concern |
| --- | --- |
| **P9-01** | Close Phase 09 policy decisions, including initial product class, defaults, architecture authority, risk policy, research policy, approval ownership, and the **repo-less-agent vs repository-bound-agent** decision. |
| **P9-02** | Create Phase 09 decision-adoption/static audit and an explicit runtime-reuse registry mapping every proposed concept to existing/new schemas, relationships, providers, and owners. |
| **P9-03** | Reconcile product-intention representation against existing raw-command/source-provenance and `change-request`/`feature` contracts; choose exactly one durable pattern. |
| **P9-04** | Reconcile product-boundary representation; prove the chosen `feature` evolution/extension or deliberate new type is schema-compatible. |
| **P9-05** | Implement product-intake canonicalization/source-idempotency contract using core mutation-plan receipts; no requirements or agent behavior yet. |
| **P9-06** | Implement exact product-boundary lifecycle: intended users, outcome, v1 inclusions/exclusions, authority, repository disposition, immutable successors. |
| **P9-07** | Define/apply explicit versioned low-risk defaults as attributed assumptions only; prove policy mismatch fails closed. |
| **P9-08** | Define the baseline Phase 09 relationship endpoint/carry-policy matrix for the representation choices already closed in P9-03/P9-04 and install only those required compatible definition changes; later new types (planning issue/design spec) own their own relationship reconciliation. No new invalidation engine. |
| **P9-09** | Prove deterministic product intake/boundary/default behavior with fresh PostgreSQL, replay/conflict, CAS, relationship, and read-after-rejection coverage. |
| **P9-10** | Define and implement interaction-profile record/lifecycle as presentation preference, explicitly separate from P8 execution-profile declarations and semantic product dependencies. |
| **P9-11** | **Milestone A promotion gate:** review P9-01–P9-10 for completeness/correctness, close audit-matrix/manifest ownership, and run provider-free operator CLI audits proving all deterministic intake/boundary/default/relationship/profile invariants and teardown. |

### Milestone B — criterion identity, requirements, planning issues, risk, and product-level readiness

| Candidate | Single owning concern |
| --- | --- |
| **P9-12** | Define product-scoped acceptance-criterion allocator contract, canonical format, non-reuse, and product ownership. |
| **P9-13** | Implement allocator state using generic immutable records + CAS; prove concurrent allocation uniqueness without module-owned DDL. |
| **P9-14** | Compose criterion allocation + requirement creation/update through a core atomic mutation plan with durable source idempotency. |
| **P9-15** | Define criterion correspondence/successor semantics: retained ID vs new ID, the durable representation of criterion supersession, and mandatory refresh of exact P7 traceability on requirement successors. The current closed acceptance-criterion item has only `id`, `statement`, and optional `status`, so any nested supersession metadata requires a compatible schema evolution or separate registry representation. |
| **P9-16** | Define closed requirement-proposal DTO over existing requirement kinds/criteria/invariants; no persistence authority. |
| **P9-17** | Implement deterministic requirement finalization/update service through existing SDLC/public façades and exact product binding. |
| **P9-18** | Decide planning-issue representation (single `planning-issue` family vs structured extensions/other reuse) and reconcile all needed relationship endpoints/carry policies. |
| **P9-19** | Implement assumption/ambiguity/contradiction issue lifecycle, materiality, owner, affected refs/gates, expiry/review trigger, and successor behavior. |
| **P9-20** | Define risk/domain-classification DTO/evaluation states and provenance; include `unclassified` as a real fail-closed state. |
| **P9-21** | Implement deterministic risk-policy evaluation and required-human-review outputs; absence of a detected risk is not proof of low risk. |
| **P9-22** | Define product-level `requirements-ready` evaluation receipt/provider separate from repository-scoped requirement readiness. |
| **P9-23** | Prove deterministic repo-less idea -> boundary -> criteria -> requirements -> issues/risk -> requirements-ready/structured-blocker reference fixture. |
| **P9-24** | **Milestone B promotion gate:** review P9-12–P9-23, close criterion/requirement/issue/risk/readiness matrix coverage, and run provider-free operator CLI audits proving the complete repo-less requirements milestone. |

**Checkpoint:** P9-24 is the first promoted implementation milestone. P9-23 proves the product/requirements state machine; P9-24 reviews and promotes that evidence. No model call is needed.

### Milestone C — graph-grounded ambiguity and clarification semantics

These rows remain deterministic/service-level and can still operate before an agent is enabled.

| Candidate | Single owning concern |
| --- | --- |
| **P9-25** | Define graph-answer composition adapter using existing `sdlc.authorized-graph-answer`; preserve its actual `answered`/`unavailable` and non-authority contract. |
| **P9-26** | Implement Phase 09 graph-context sufficiency/conflict classifier over exact returned sources (`sufficient`, `partial`, `conflicting`, `insufficient`, `human-decision`). |
| **P9-27** | Implement deterministic ambiguity disposition policy: explicit default / bounded-more-analysis / ask-human / block / reject. |
| **P9-28** | Define semantic question-equivalence key as an extension/companion to existing `clarification-request.questionId`; no new question schema. |
| **P9-29** | Implement dependency ordering, independent batching, priority, question budget, and answered-equivalent suppression using existing clarification structure. |
| **P9-30** | Define structured-answer application mappings and exact permitted successor targets; separate human answer provenance from interpretation. |
| **P9-31** | Implement structured human-answer application using existing human-attribution/stale-ref protections plus core mutation plans/CAS. |
| **P9-32** | Implement free-text answer interpretation as a proposal-only operation requiring normal finalization authority. |
| **P9-33** | Implement exact dependent-readiness dirty notification/re-evaluation after accepted answers by composing existing provider/projection mechanisms. |
| **P9-34** | Prove graph-answered/no-question, graph-unavailable, partial, conflicting, dependency-ordered, independent-batch, stale-answer, wrong-human, duplicate-equivalent, and free-text proposal fixtures. |
| **P9-35** | **Milestone C promotion gate:** review P9-25–P9-34, close graph/clarification audit ownership, and run provider-free operator CLI audits proving graph-before-ask, question policy, human authority, stale/replay rejection, and targeted re-evaluation. |

### Milestone D — repository binding and trusted planning-agent entry

The first review placed agents too early. The current Workflow target contract makes repository binding an explicit prerequisite unless P9-01 selects and separately implements a generic non-repository Workflow scope extension.

| Candidate | Single owning concern |
| --- | --- |
| **P9-36** | Implement exact repository/branch binding of a current product boundary without implying code-aware design readiness; prove successor/staleness behavior. |
| **P9-37** | Define Phase 09 planning Workflow target/provider over exact repository-bound product/requirements inputs and deterministic readiness; no model yet. |
| **P9-38** | Register restricted requirement-author role/profile declaration and exact capability requirements using existing P8 profile registry. |
| **P9-39** | Register only trusted profile-bound planning tool descriptors through existing agent-tool registry; no direct DB/repository/approval tools. |
| **P9-40** | Compose claim -> attempt manifest -> bounded/redacted context -> restricted session for the requirement-author target using the existing P8 trust path. |
| **P9-41** | Execute fake-provider requirement proposal through the full Workflow/session boundary; validate/persist proposal only through deterministic Phase 09 finalization services. |
| **P9-42** | Prove agent cannot answer clarifications, allocate criterion IDs directly, finalize requirements, widen scope, bypass target/profile/capability checks, or create execution authority. |
| **P9-43** | Prove one repository-bound progressive requirement-discovery loop: proposal -> graph/disposition -> clarification if needed -> human answer -> exact re-evaluation -> finalized current requirement state. |
| **P9-44** | **Milestone D promotion gate — LIVE REQUIRED:** review P9-36–P9-43, close Workflow/agent matrix ownership, run a separate mock requirement-agent operator audit in the default aggregate, and require a separate live requirement-author audit under `audit:log-all --allow-live-agents` before promotion. |

### Milestone E — architecture decisions and product/system design

| Candidate | Single owning concern |
| --- | --- |
| **P9-45** | Define architecture-driver scenario structure and exact links to current requirements/risk; choose nested/extension vs first-class identity deliberately. |
| **P9-46** | Register bounded architecture-proposal role/profile/tools through the same P8 trust path; no technology-selection authority. |
| **P9-47** | Implement architecture decision proposal using existing `decision` kinds, alternatives, consequences, exact sources, assumptions, trade-offs, and required spikes. |
| **P9-48** | Implement architecture selection/finalization service enforcing policy/human authority and CAS against stale decision/product versions. |
| **P9-49** | Define product-level `architecture-ready` evaluator over current exact requirements, risk state, required decisions/spikes, and policy. |
| **P9-50** | Close pre-commit design representation and install schema/relationship definitions for one `design-spec` family if approved; explicitly preserve existing `design-brief`. |
| **P9-51** | Implement system-context/trust-boundary/data-flow design proposal into `design-spec`; unspecified external authority/data flow remains explicit issue/blocker. |
| **P9-52** | Implement security/privacy/operability obligation derivation into exact requirement/design/test obligations; no compliance claim. |
| **P9-53** | Implement nested addressable component responsibility/dependency allocation inside design-spec; do not introduce first-class `component` records yet unless P9-50 explicitly approves them. |
| **P9-54** | Implement detailed interface/state/error/failure/observability design proposal and exact unresolved-question propagation. |
| **P9-55** | Implement product-level design-strategy-ready evaluation over current architecture/design/issues/obligations. |
| **P9-56** | Prove architecture/system-design fixtures: competing technology choices, required spike, external API unknown, authz/privacy obligations, state transitions, stale architecture, and unaffected-branch preservation. |
| **P9-57** | **Milestone E promotion gate — LIVE REQUIRED:** review P9-45–P9-56, close architecture/design matrix ownership, run separate mock architecture-agent and live architecture-agent operator audits, and prove deterministic design/security/privacy/operability invariants before promotion. |

### Milestone F — test strategy and P7-compatible scoped-work handoff

| Candidate | Single owning concern |
| --- | --- |
| **P9-58** | Define initial test-strategy mapping contract from exact requirement criteria/invariants and design/security obligations to existing `test-case`/step identities. |
| **P9-59** | Implement bounded test-case/test-step proposal/finalization by composing existing Phase 02 planning validation; preserve exact criterion IDs; register/use a restricted test-planner role/profile/tool path when producing automated agent proposals. |
| **P9-60** | Materialize/refresh exact P7 traceability maps for current requirement/test versions; prove old maps stale after requirement successor even when criterion ID is retained. |
| **P9-61** | Compose existing P7 policy-aware coverage; preserve `complete/conflicting/insufficient/unverifiable/manual-required` semantics. |
| **P9-62** | Define/implement Phase 09 product-level `test-strategy-linked` evaluation receipt; it may depend on P7 mapping/coverage but does not duplicate coverage logic. |
| **P9-63** | Materialize a repository-scoped exact `work-item` with current requirements/architecture/test gate inputs in the shape consumed by `sdlc.eligible-scoped-work`. |
| **P9-64** | Compose existing P7 eligible-scoped-work provider/projection; prove missing/stale/unauthorized/unanswered-child inputs fail closed and only dependent work becomes dirty. |
| **P9-65** | Prove full product-discovery handoff fixture: idea -> requirements -> architecture -> system design -> tests -> exact eligible scoped work, with no new planned-commit authority in Phase 09. |
| **P9-66** | **Milestone F promotion gate — LIVE REQUIRED:** review P9-58–P9-65, close test/traceability/coverage/scoped-work audit ownership, require a dedicated live test-planner operator audit under `audit:log-all --allow-live-agents`, and prove CLI-visible test-generation plus exact P7 handoff invariants before promotion. A separate mock/provider-free test-planner audit is optional and is not a promotion prerequisite. |

### Milestone G — existing P7/P6/P8 downstream composition and phase closure

| Candidate | Single owning concern |
| --- | --- |
| **P9-67** | End-to-end composition fixture invokes existing P7 focused decomposer on the Phase 09 eligible scoped work and proves exact product/criterion/design/test provenance survives into proposed planned-commit successors. |
| **P9-68** | Compose existing P7 commit-scoped design explorer and existing planned-commit finalization/P6 readiness; prove Phase 09 cannot override stale/blocked P6 readiness. |
| **P9-69** | Run the full deterministic/fake-provider reference path through existing P8 execution boundary where policy allows; verify no duplicate authority/evidence path was introduced. |
| **P9-70** | **Milestone G / Phase 09 final promotion gate — LIVE REQUIRED:** review P9-67–P9-69 and all prior promoted milestone evidence, close the final audit matrix/manifest, run separate fake-provider and live-agent end-to-end operator audits through P7/P6/P8 boundaries, execute the full adversarial ladder, and record evidence-only promotion/deferral plus teardown/absence proof. |

### Why the revised sequence is smaller than a naive full rebuild

The sequence still has many commits, but several entire implementation families disappear because the audit proves they already exist:

- no new generic invalidation engine;
- no new question schema;
- no new coverage evaluator;
- no new planned-commit readiness evaluator;
- no new generic decomposer;
- no new commit-scoped design explorer;
- no new runner/worker/claim/lease/session system;
- no module-owned persistence/transaction layer.

The Phase 09 work is mostly **new upstream semantics + adapters/projections into established contracts**.

---

### Detailed per-step specification

The following detail is intended to be the **minimum contract surface** for each candidate commit. The invariant lists are the behaviors that a strict executable owner should prove. Use-case references point to the original Phase 09 catalog (UC-01–UC-41) and the audit-derived additions in Section 14 (UC-42–UC-56). They are not meant to imply that one step owns the entire end-to-end use case; each step proves only the slice within its owning concern.

#### P9-01 — Close Phase 09 policy decisions

**Invariants to test**

- `P9-01-I1`: Every Phase 09 policy question named by the step has exactly one recorded disposition: approved choice, explicit deferral with blocker, or out-of-scope decision; no decision is silently implicit.
- `P9-01-I2`: Every approved choice names the authority that may make it and records the exact decision/policy version consumed by downstream steps.
- `P9-01-I3`: The repository-scope decision is internally consistent: if repository-bound agents are selected, no later planning-agent target may become eligible before exact repository/branch binding; if a generic repo-less Workflow extension is selected, it is separately owned and audited before SDLC consumption.

**Use cases to test**

- `UC-11` — Safe policy default: confirms the default policy itself is explicitly authorized.
- `UC-12` / `UC-23` — Material customer/financial-data and high-impact domains: confirms required-human-review policy is closed rather than inferred.
- `UC-49` / `UC-50` — Repo-less deterministic discovery and agent-before-repository behavior.
- `UC-55` — Provider-free reference proof: confirms promotion/evidence policy distinguishes deterministic from live-provider evidence.

**Design considerations**

- Separate product policy decisions from runtime architecture decisions so later changes can invalidate only the relevant consumers.
- Record policy versions as exact downstream inputs; prose in this review is not runtime authority.
- Prefer explicit deferral over a broad placeholder choice when the underlying runtime contract is not yet proven.

**Non-goals**

- Implementing any Phase 09 schema, provider, agent, or migration.
- Selecting architecture or technology for a particular future product.
- Treating planning recommendations in this review as already-approved decisions.

#### P9-02 — Decision adoption audit and runtime-reuse registry

**Invariants to test**

- `P9-02-I1`: Every Phase 09 concept is mapped to one authoritative runtime representation/owner: reused existing contract, compatible extension, or intentionally new contract.
- `P9-02-I2`: The registry detects duplicate ownership, undocumented new infrastructure, and decisions referenced without an adopted exact version.
- `P9-02-I3`: Static audit failure is non-mutating and blocks promotion when the documented adoption registry diverges from the implemented/schema-visible runtime.

**Use cases to test**

- `UC-45` — Relationship endpoint incompatibility: registry must identify relationship-definition work rather than assuming predicate-name reuse.
- `UC-52` — System design versus commit design: records `design-spec` versus existing `design-brief` ownership distinctly.
- `UC-53` / `UC-54` — P7 handoff freshness and P7 decomposer authority: records reuse instead of duplicate Phase 09 authorities.
- `UC-55` — Provider-free proof: registry distinguishes evidence tiers and owners.

**Design considerations**

- Make the registry machine-checkable enough for a static audit rather than relying only on narrative documentation.
- Seed the registry from the audited schema/relationship/provider inventory, then add Phase 09 decisions deliberately.
- Include relationship endpoint/carry-policy ownership and readiness-provider ownership, not only logical-type names.

**Non-goals**

- Creating the runtime contracts listed in the registry.
- Re-running or replacing the generic command/schema introspection facilities.
- Resolving product semantics that belong to later steps.

#### P9-03 — Product-intention representation reconciliation

**Invariants to test**

- `P9-03-I1`: One and only one durable pattern is selected for preserving the exact originating human product statement and its source/idempotency provenance.
- `P9-03-I2`: The selected representation preserves the raw human source separately from later normalized boundary/requirement interpretations.
- `P9-03-I3`: Existing `change-request`/`feature` meanings are not broadened incompatibly merely to avoid adding a new type.

**Use cases to test**

- `UC-01`–`UC-05` — Clear idea, missing user, vague outcome, explicit exclusions, and contradictory scope all begin from an exact preserved intention.
- `UC-43` — Atomic intake compound failure: source provenance must not be partially persisted if the compound operation fails.
- `UC-49` — Repo-less deterministic discovery: intention persistence must not require repository scope unless explicitly chosen by policy.

**Design considerations**

- Prefer the already-proven P8 exact command/source-provenance pattern when it is semantically sufficient.
- Keep provenance fields canonical and stable enough for replay comparison.
- Decide whether intention is independently versioned or immutable source input linked to successor product boundaries; do not leave both models active.

**Non-goals**

- Deriving requirements or acceptance criteria.
- Normalizing ambiguous scope into facts.
- Starting Workflow/agent execution.

#### P9-04 — Product-boundary representation reconciliation

**Invariants to test**

- `P9-04-I1`: The selected product-boundary representation can express intended users, desired outcome, v1 inclusions, explicit exclusions, authority, and repository disposition without opaque unvalidated prose-only fields.
- `P9-04-I2`: Schema evolution or a new logical type is backward-compatible with existing audited `feature` usage and relationship definitions.
- `P9-04-I3`: Product-boundary identity is distinct from exact version identity so successors preserve one logical product while stale versions remain addressable historically.

**Use cases to test**

- `UC-02`–`UC-05` — Missing user, unobservable outcome, exclusions, and contradiction.
- `UC-08` / `UC-38` — Scope change against an exclusion and later external-customer scope expansion.
- `UC-49` — Product boundary may exist before repository binding under the recommended first-slice policy.

**Design considerations**

- Treat existing `feature` as the primary reuse candidate because its audited relationship vocabulary already supports product containment/decomposition.
- If extensions are used, keep core readiness-critical fields schema-addressable rather than hiding them under an unconstrained map.
- Keep product boundary distinct from interaction profile and repository binding so their successor lifecycles do not force unnecessary semantic invalidation.

**Non-goals**

- Selecting architecture or implementation technology.
- Applying policy defaults; that is P9-07.
- Creating repository-bound scoped work.

#### P9-05 — Product-intake canonicalization and source idempotency

**Invariants to test**

- `P9-05-I1`: Same source idempotency key plus canonically identical intake content returns the prior durable receipt without duplicate records/relationships.
- `P9-05-I2`: Same key plus different canonical content returns a bounded conflict and performs zero mutation.
- `P9-05-I3`: Canonicalization is deterministic across direct and command-file/module invocation paths for the same normalized semantic input.

**Use cases to test**

- `UC-01` / `UC-04` — Clear bounded ideas replay identically.
- `UC-43` — Compound intake failure rolls back the entire mutation plan.
- Replay/conflict behavior underlying `UC-16` — stale/replayed inputs remain non-mutating when they target superseded semantic state.

**Design considerations**

- Reuse core mutation-plan receipts rather than creating Phase 09 receipt storage.
- Canonicalize structured fields, not presentation whitespace or generated prose that should not define identity.
- Ensure the exact human source remains available even if the canonical comparison payload is normalized.

**Non-goals**

- Creating requirements, assumptions, or questions.
- Performing semantic deduplication of differently worded product ideas.
- Implementing product-boundary successor logic.

#### P9-06 — Exact product-boundary lifecycle

**Invariants to test**

- `P9-06-I1`: Boundary changes create immutable successors; prior exact versions remain queryable and exactly one current version exists.
- `P9-06-I2`: Stale CAS attempts cannot overwrite a newer boundary version and rejected writes leave the current state unchanged.
- `P9-06-I3`: Explicit inclusions/exclusions and authority/source refs survive successor creation unless deliberately changed; a successor never silently drops an exclusion.

**Use cases to test**

- `UC-04` — Explicit v1 inclusions/exclusions persist exactly.
- `UC-08` / `UC-38` / `UC-39` — Authorized scope or technology-driving changes create successor state and stale dependent exact inputs.
- `UC-49` — Repo-less product lifecycle is supported independently of Workflow dispatch.

**Design considerations**

- Use generic record successor/version semantics and CAS already proven by the audit.
- Keep source refs exact enough that readiness evaluators can identify which downstream results are stale.
- Avoid making interaction-profile changes exact semantic inputs of the boundary unless a product requirement explicitly depends on them.

**Non-goals**

- Computing change impact across every downstream artifact; each downstream provider owns freshness over cited inputs.
- Applying defaults or resolving contradictions.
- Producing repository-aware code design.

#### P9-07 — Versioned low-risk defaults as assumptions

**Invariants to test**

- `P9-07-I1`: A default is applied only when an exact adopted policy/version authorizes it for the current classified product context.
- `P9-07-I2`: Every applied default is durably attributable as an assumption to its policy/version and is never stored or presented as a verified human fact.
- `P9-07-I3`: Policy mismatch, ambiguous applicability, or material risk returns a structured blocker/issue rather than silently applying the default.

**Use cases to test**

- `UC-01` — Local reading-list defaults may apply only under matching low-risk policy.
- `UC-11` — Safe policy default is visible, attributed, and changeable.
- `UC-12` / `UC-23` — Customer/financial or high-impact cases cannot inherit low-risk defaults by absence of contrary facts.
- `UC-40` — Expiring/non-blocking assumption affects only dependent work when its review trigger fires.

**Design considerations**

- B0010 adopts the representation portion of P9-D08 as `phase09-b0010-assumption-contract@1.0.0`: P9-07 uses one first-class `planning-issue` logical family with an assumption-only v1 payload, while P9-18 later evolves that family for ambiguity/contradiction semantics. P9-07 must not invent a temporary private issue store.
- Record applicability inputs explicitly so later policy changes can identify which assumptions require reevaluation.
- Defaults should be deterministic policy outputs; agent confidence is not a default-selection input.

**Non-goals**

- General ambiguity/contradiction lifecycle beyond what is necessary to record an applied default.
- Human approval of high-risk choices.
- Architecture selection.

#### P9-08 — Baseline relationship endpoint and carry-policy matrix

**Invariants to test**

- `P9-08-I1`: Every Phase 09 relationship used by P9-03/P9-04/P9-07 has an installed definition whose endpoint logical-type allowlists match the intended source/target types.
- `P9-08-I2`: Carry policy across successor versions is explicitly selected and tested; no relationship is inherited merely because predicate names match.
- `P9-08-I3`: Attempts to create disallowed endpoints, illegal cardinality, or prohibited cycles fail closed with no relationship mutation.

**Use cases to test**

- `UC-38` / `UC-39` — Scope/technology successors carry or invalidate only relationships allowed by policy.
- `UC-40` — Assumption review/expiry does not stale unrelated branches.
- `UC-45` — Relationship endpoint incompatibility fails rather than bypassing governance.
- `UC-51` — Interaction profile has no accidental semantic dependency relationship.

**Design considerations**

- Reuse `contains`, `decomposes`, `constrains`, `clarifies`, `resolvedBy`, `supersedes`, and other existing predicates only where audited endpoint semantics actually fit.
- Do not repurpose the current evidentiary `contradicts` relation for planning contradictions unless its contract is deliberately evolved.
- Treat relationship definitions as schema-level contracts with compatibility/audit ownership.

**Non-goals**

- Building a new dependency/invalidation graph engine.
- Defining later planning-issue or design-spec relationships before those representations are closed.
- General changes to temporal lifecycle infrastructure.

#### P9-09 — Deterministic intake/boundary/default PostgreSQL proof

**Invariants to test**

- `P9-09-I1`: Fresh-database fixture proves durable exact intake, boundary, defaults, source receipt, and governed relationships together.
- `P9-09-I2`: Replay, same-key/different-content conflict, stale CAS, invalid relationship, and injected late mutation-plan failure all leave the database in the expected non-partial state.
- `P9-09-I3`: Fixture teardown removes all created Phase 09 state and subsequent reads prove absence rather than assuming cleanup succeeded.

**Use cases to test**

- `UC-01`, `UC-04`, `UC-05`, `UC-11` — representative intake/boundary/default behavior.
- `UC-43` — atomic compound failure.
- `UC-45` — endpoint enforcement.
- Relevant portions of `UC-38` — successor boundary leaves prior history intact.

**Design considerations**

- Make this an operational audit, not a unit-only assertion bundle.
- Include read-after-rejection checks for every negative write path.
- Assert exact persisted versions/relationships/receipts rather than only CLI exit codes.

**Non-goals**

- Requirement generation or criterion allocation.
- Any model/provider execution.
- Promotion of the whole Phase 09 milestone.

#### P9-10 — Interaction-profile record and lifecycle

**Invariants to test**

- `P9-10-I1`: Interaction profile is a distinct logical contract from P8 agent execution profiles and cannot grant model/tool/capability authority.
- `P9-10-I2`: Profile successors affect future presentation/prompt rendering but do not mark semantic requirements/architecture/test readiness stale unless an explicit semantic dependency exists.
- `P9-10-I3`: Stale profile updates obey normal immutable-version/CAS semantics.

**Use cases to test**

- `UC-51` — Interaction profile successor changes presentation while semantic artifacts remain current.
- `UC-13` / `UC-14` — Later question batching/order may honor declared interaction preferences without changing question authority semantics.
- `UC-49` — Interaction preferences can exist repo-less.

**Design considerations**

- Keep fields limited to interaction cadence/depth/presentation/default-display preferences; product truths belong elsewhere.
- Avoid naming collisions with existing Workflow profile declarations.
- Do not include the interaction profile in readiness input digests unless a gate genuinely depends on presentation semantics.

**Non-goals**

- Configuring agent model/provider/tool capabilities.
- Altering product scope or requirements.
- Acting as human approval or preference evidence for product decisions.

#### P9-11 — Milestone A promotion gate — deterministic product-intake foundation

**Invariants to test**

- `P9-11-I1`: Every P9-01–P9-10 material claim has been reviewed against the committed implementation and has fresh evidence at its required tier; a discovered defect or missing behavior is reopened in its earliest owning row rather than implemented in this gate.
- `P9-11-I2`: The Phase 09 audit matrix/manifest maps every Milestone A invariant and use-case slice to a dedicated executable/static owner with no orphaned, duplicate, unknown, or aggregate-only ownership; `Implemented` without an owner is rejected.
- `P9-11-I3`: Provider-free operator audits exercise the actual CLI/public command surface for product intake, boundary successors, defaults/assumptions, relationship governance, replay/conflict/CAS rejection, interaction-profile lifecycle, and teardown/absence; `npm run audit:log-all` passes Milestone A without contacting a live provider.

**Use cases to test**

- `UC-01`, `UC-04`, `UC-05`, `UC-11` — product intake, explicit boundary/exclusions, contradiction-safe behavior, and policy defaults.
- `UC-38`, `UC-43`, `UC-45`, `UC-49`, `UC-51` — successor behavior, atomic failure/non-mutation, relationship endpoint enforcement, repo-less deterministic discovery, and non-semantic interaction-profile evolution.

**Design considerations**

- Follow the P6/P7/P8 gate pattern: inventory evidence, publish matrix/manifest mappings, run strict operator audits after the last relevant change, perform scoped diff/review, then record a promotion/deferral decision.
- Operator audit output should show safe normalized CLI inputs/results/errors, exact exit status, durable before/after records/relationships/receipts, and explicit post-teardown absence.
- This milestone is intentionally provider-free; no live-agent evidence is required or permitted as a substitute for deterministic proof.

**Non-goals**

- Implementing requirements, planning issues, risk classification, or agent behavior.
- Repairing runtime defects inside the gate commit.
- Promoting later Phase 09 milestones or the entire phase.

#### P9-12 — Acceptance-criterion allocator contract

**Invariants to test**

- `P9-12-I1`: Criterion IDs are unique within one product scope, stable once allocated, and monotonically non-reused even after supersession/removal.
- `P9-12-I2`: Allocation format and product ownership are deterministic and validated before persistence.
- `P9-12-I3`: The allocator contract distinguishes identity allocation from criterion semantic finalization; allocation alone does not approve a criterion statement.

**Use cases to test**

- `UC-06` — Observable acceptance criteria receive addressable product-scoped IDs.
- `UC-09` — Incomplete requirement cannot be made ready merely because IDs were allocated.
- `UC-42` — Concurrent criterion allocation requires unique outcomes.
- `UC-44` — Later requirement successor may retain identity only under explicit correspondence semantics.

**Design considerations**

- Define a canonical product-scope key independent of mutable product version.
- Decide the human-readable ID format and collision behavior before implementation.
- Keep numbering semantics separate from ordering/priority semantics.

**Non-goals**

- Implementing concurrent allocation; P9-13 owns that.
- Defining criterion successor correspondence; P9-15 owns that.
- Creating P7 traceability mappings.

#### P9-13 — CAS-backed allocator state

**Invariants to test**

- `P9-13-I1`: Two concurrent allocations against the same allocator version cannot return the same criterion number.
- `P9-13-I2`: Exactly one stale CAS attempt loses; retry from the new current allocator state yields the next unused number without gaps caused by committed duplicates.
- `P9-13-I3`: Allocator persistence uses generic immutable records/CAS and introduces no module-owned DDL, lock table, or transaction handle.

**Use cases to test**

- `UC-42` — Concurrent criterion allocation.
- `UC-43` — If allocation participates in a later failing compound mutation, no duplicate side effects survive.
- Stress variant of `UC-06` — multiple criteria allocated for the same product remain distinct.

**Design considerations**

- Prefer one allocator logical record per product scope with `nextNumber` and policy/version metadata.
- Define retry ownership explicitly: service retries boundedly or caller receives conflict; do not hide unbounded loops.
- Preserve auditability of allocated numbers even when requirement persistence follows in a separate atomic step.

**Non-goals**

- Requirement creation/finalization.
- Semantic criterion equivalence detection.
- Database-specific sequences owned by the SDLC module.

#### P9-14 — Atomic criterion allocation plus requirement mutation

**Invariants to test**

- `P9-14-I1`: Criterion allocation, requirement record creation/update, required exact relationships, and source receipt commit atomically through one core mutation plan where the chosen representation permits it.
- `P9-14-I2`: A fault in any later stage rolls back all earlier candidates; no allocated criterion is observably attached to a missing/failed requirement mutation.
- `P9-14-I3`: Exact replay returns the prior receipt; same source key with different canonical content conflicts without consuming another semantic allocation.

**Use cases to test**

- `UC-06` / `UC-09` — criterion-bearing requirement creation and incomplete criteria handling.
- `UC-42` — concurrent allocation plus mutation does not duplicate side effects.
- `UC-43` — atomic intake/compound failure pattern applied to requirement creation.

**Design considerations**

- Use deterministic mutation-plan aliases and prevalidate all references before persistence.
- Decide whether allocator advancement and requirement mutation can be one plan under current core façades; if not, document the exact compensating/idempotency contract rather than inventing a private transaction.
- Keep criterion allocator receipt provenance linked to the originating product/requirement operation.

**Non-goals**

- Deciding whether a successor criterion keeps its ID.
- Agent-generated requirement proposals.
- Readiness evaluation.

#### P9-15 — Criterion correspondence and successor semantics

**Invariants to test**

- `P9-15-I1`: Retaining a criterion ID across a requirement successor requires an explicit approved correspondence rule; textual similarity or model confidence alone is insufficient.
- `P9-15-I2`: Material semantic change allocates a new criterion ID and preserves historical predecessor/supersession provenance in the representation selected by this step.
- `P9-15-I3`: Even when the criterion ID is retained, P7 traceability tied to the old exact requirement version becomes stale and must be refreshed.

**Use cases to test**

- `UC-06` — stable observable criterion semantics.
- `UC-08` — scope change can materially alter criterion meaning.
- `UC-32` — stale evidence/plan after upstream change.
- `UC-44` — retained criterion ID still forces exact traceability refresh.

**Design considerations**

- Close the representation gap explicitly: compatible acceptance-criterion schema evolution versus separate product-scoped criterion registry.
- Define who/what may assert “semantically same criterion” and how the decision is versioned.
- Avoid encoding evidence freshness into the criterion ID itself; exact source versions remain authoritative.

**Non-goals**

- Re-running coverage automatically; P9-60/P9-61 own traceability/coverage refresh.
- Treating a retained ID as proof tests remain valid.
- Introducing a second requirement versioning mechanism.

#### P9-16 — Closed requirement-proposal DTO

**Invariants to test**

- `P9-16-I1`: Proposal schema accepts only existing approved requirement kinds, addressable criteria/invariants, exact source refs, assumptions/issues refs, and explicitly allowed extension fields.
- `P9-16-I2`: Unknown fields, invented authorities, malformed criterion IDs, or unsupported logical types fail schema validation before persistence.
- `P9-16-I3`: A valid proposal is still non-authoritative and cannot mark a requirement finalized/ready by itself.

**Use cases to test**

- `UC-06`–`UC-10` — user story, vague NFR, exclusion conflict, missing acceptance conditions, and compound epic.
- `UC-24` — durability/recovery requirement proposal includes measurable acceptance obligations rather than execution claims.
- Adversarial catalog case — model invents user/regulation/integration/criterion/policy.

**Design considerations**

- Reuse existing requirement kinds and nested criterion/invariant schema shapes instead of a parallel requirement model.
- Separate proposal provenance (role/profile/context) from finalized requirement authority.
- Keep the DTO usable by deterministic fixtures before agents are introduced.

**Non-goals**

- Persisting/finalizing proposals.
- Allocating criterion IDs directly from the proposal generator.
- Architecture or test-case generation.

#### P9-17 — Deterministic requirement finalization/update service

**Invariants to test**

- `P9-17-I1`: Finalization validates exact current product binding, approved criterion identities, requirement schema, source refs, and required authority before mutation.
- `P9-17-I2`: Updates create immutable requirement successors and stale CAS/wrong-product/wrong-version attempts are rejected without mutation.
- `P9-17-I3`: The service never accepts agent/model provenance as human approval or execution evidence.

**Use cases to test**

- `UC-06` — finalized observable criteria.
- `UC-08` / `UC-09` / `UC-10` — conflict, incompleteness, and epic splitting remain bounded rather than silently finalized.
- `UC-32` / `UC-44` — successor creation causes exact downstream traceability staleness.

**Design considerations**

- Route through existing SDLC/public mutation façades; no module-owned transaction port.
- Keep finalization policy explicit about whether some low-risk requirements may be policy-finalized versus requiring human authority.
- Emit exact relationship/source metadata needed by later readiness and P7 traceability.

**Non-goals**

- Generating requirement prose.
- Deciding architecture.
- Computing product-level requirements readiness; P9-22 owns that.

#### P9-18 — Planning-issue representation and relationship reconciliation

**Invariants to test**

- `P9-18-I1`: The chosen representation can distinguish at least assumption, ambiguity, and contradiction kinds with exact affected refs/gates and durable provenance.
- `P9-18-I2`: Relationship definitions explicitly support the selected issue endpoints/carry policies; the existing evidentiary `contradicts` predicate is not reused incompatibly.
- `P9-18-I3`: Issue identity/lifecycle is versioned independently enough to preserve rejected/resolved history without mutating prior meaning.

**Use cases to test**

- `UC-05` — contradictory scope.
- `UC-07`, `UC-09`, `UC-12`, `UC-20`, `UC-27`, `UC-31` — multiple ambiguity families.
- `UC-15` / `UC-40` / `UC-41` — policy conflict, expiring assumption, rejected proposal.
- `UC-45` — endpoint incompatibility.

**Design considerations**

- B0010 has adopted one closed planning-issue family for P9-07 assumptions. P9-18 must evolve that family for ambiguity/contradiction kinds rather than create a competing assumption model.
- Preserve all valid P9-07 assumption records and semantics while defining the later kind-specific authorities and lifecycle.
- Define whether issue resolution uses existing `resolvedBy` after endpoint evolution or another explicit relation.

**Non-goals**

- Human questioning policy.
- Risk classification as a synonym for generic ambiguity.
- New generic relationship storage infrastructure.

#### P9-19 — Planning-issue lifecycle

**Invariants to test**

- `P9-19-I1`: Each issue persists kind, materiality, owner, exact affected refs/gates, source/policy provenance, and any expiry/review trigger required by its kind.
- `P9-19-I2`: Resolving, superseding, expiring, or rejecting an issue creates durable successor/history and cannot silently rewrite the original issue.
- `P9-19-I3`: Non-blocking issues do not block unrelated readiness; blocking issues affect only gates/dependents they explicitly target.

**Use cases to test**

- `UC-05` / `UC-15` — contradiction and policy conflict remain explicit blockers.
- `UC-16` — stale/replayed answer cannot resolve a superseded issue.
- `UC-40` — assumption expiry triggers bounded review without stopping unrelated work.
- `UC-41` — rejected proposal/rationale remains historical.

**Design considerations**

- Separate issue state from human question state; not every issue requires clarification.
- Store affected exact refs plus stable logical targets where needed for successor reevaluation.
- Ensure expiry/review scheduling is represented as domain state, not hidden in agent memory.

**Non-goals**

- Selecting a human question.
- Applying architecture decisions.
- Global project blocking from any unresolved issue.

#### P9-20 — Risk/domain-classification contract

**Invariants to test**

- `P9-20-I1`: Classification uses a closed, versioned state vocabulary that includes `unclassified` and records exact input/provenance/policy version.
- `P9-20-I2`: `unclassified` is not equivalent to `low-risk`, and absence of a recognized risk signal cannot automatically produce low-risk classification.
- `P9-20-I3`: Classification records do not themselves approve risk acceptance or architecture progression.

**Use cases to test**

- `UC-12` — customer/financial-data sensitivity.
- `UC-21` / `UC-22` — personal data and authorization obligations.
- `UC-23` — high-impact banking domain.
- `UC-49` — risk classification operates repo-less.

**Design considerations**

- Prefer a compact deterministic evaluation/structured state attached to exact product inputs before creating another independently mutable artifact family.
- Keep domain classification distinct from individual security/privacy requirements derived later.
- Preserve the facts that caused classification so policy reevaluation can be deterministic.

**Non-goals**

- Compliance certification.
- Human risk acceptance.
- Architecture selection.

#### P9-21 — Deterministic risk-policy evaluation

**Invariants to test**

- `P9-21-I1`: Exact classification + adopted risk policy deterministically yields one bounded disposition such as continue, require-human-review, remain-unclassified/block, or reject unauthorized transition.
- `P9-21-I2`: High-impact or policy-sensitive categories cannot progress through a low-risk default path without the required named authority.
- `P9-21-I3`: Policy/version change marks only evaluations depending on that exact policy/classification stale; historical evaluations remain immutable.

**Use cases to test**

- `UC-12` — portal/invoice data requires risk-sensitive questioning/review.
- `UC-15` — human answer conflicting with policy remains blocked/escalated.
- `UC-21`–`UC-23` — personal data, authz, and high-impact domain.
- `UC-55` — evidence policy itself is not bypassed by provider-free results.

**Design considerations**

- Keep evaluator read-only with respect to human authority; it reports required authority, not substitutes for it.
- Make policy inputs exact and digestible for readiness receipts.
- Avoid model-classifier-only risk decisions in the authoritative path unless a future policy explicitly treats the model as a non-authoritative signal.

**Non-goals**

- Producing security/privacy control designs.
- Accepting business risk on behalf of humans.
- Repository/Workflow dispatch.

#### P9-22 — Product-level requirements-ready evaluator

**Invariants to test**

- `P9-22-I1`: `requirements-ready` cites exact current product boundary, finalized requirements/criteria, relevant planning issues, risk classification/evaluation, and governing policy/evaluator versions.
- `P9-22-I2`: Material unanswered issue, contradiction, missing acceptance condition, unclassified/blocked risk, stale exact input, or unauthorized finalization yields a fail-closed structured non-ready result.
- `P9-22-I3`: The receipt is product-level and does not require or imply repository/branch readiness, Workflow eligibility, architecture readiness, or execution authority.

**Use cases to test**

- `UC-01`–`UC-10` — core product/requirements cases.
- `UC-12` / `UC-15` — risk/policy blockers.
- `UC-40` — non-blocking assumption does not block unrelated readiness.
- `UC-49` — repo-less requirements-ready evaluation.

**Design considerations**

- Model this after existing exact-input readiness providers: deterministic input digest, ordered reasons, immutable evaluation/projection semantics.
- Reuse targeted dirty-target notification rather than broad invalidation.
- Keep the result vocabulary small and machine-actionable.

**Non-goals**

- Repository-scoped requirement readiness already present in existing schemas.
- Architecture or test readiness.
- Human approval.

#### P9-23 — Deterministic repo-less product/requirements reference fixture

**Invariants to test**

- `P9-23-I1`: The entire idea -> boundary -> defaults -> criteria -> requirements -> issues/risk -> requirements-ready path executes without any model/provider or repository binding.
- `P9-23-I2`: Negative branches prove replay/conflict, stale CAS, relationship rejection, unclassified risk, blocking contradiction, and partial mutation rollback with read-after-rejection non-mutation.
- `P9-23-I3`: Fixture teardown proves no residual product, allocator, requirement, issue, relationship, receipt, or readiness state remains.

**Use cases to test**

- `UC-01` — clear low-risk local application reaches ready.
- `UC-02`, `UC-03`, `UC-05`, `UC-07`, `UC-09` — representative blockers remain structured/non-dispatchable.
- `UC-42`–`UC-45` — concurrency, atomicity, criterion successor traceability preconditions, relationship governance.
- `UC-49` — repo-less deterministic discovery.

**Design considerations**

- Use a fresh PostgreSQL fixture and public/registered command/service paths wherever possible.
- Keep one canonical low-risk reference product so later milestones can extend the same scenario without changing earlier proof meaning.
- Make this a promotion checkpoint for deterministic product discovery only, not for agents/architecture/execution.

**Non-goals**

- Agent-generated proposals.
- Repository binding or P7 handoff.
- Live-provider evidence.

#### P9-24 — Milestone B promotion gate — requirements core

**Invariants to test**

- `P9-24-I1`: Every P9-12–P9-23 requirement/criterion/issue/risk/readiness claim has fresh row-owned proof, including concurrency, atomic mutation, stale exact refs, risk `unclassified`, and structured blocker behavior; discovered defects return to the owning step.
- `P9-24-I2`: The audit matrix and manifest give criterion allocation, requirement mutation, planning-issue lifecycle, risk policy, and product-level requirements-ready claims dedicated owners and reject missing/duplicate mappings or matrix promotion without executable proof.
- `P9-24-I3`: Provider-free operator audits demonstrate the repo-less idea -> boundary -> criteria -> requirements -> issues/risk -> readiness path through real CLI/public commands, with replay/conflict/read-after-rejection and teardown/absence; no model/provider invocation is needed for promotion.

**Use cases to test**

- `UC-03`, `UC-06`–`UC-12`, `UC-15`, `UC-16`, `UC-23`, `UC-31`, `UC-32`, `UC-40` — requirement completeness, measurable criteria, successor/conflict behavior, risk gates, stale state, and assumption expiry.
- `UC-42`–`UC-44`, `UC-49`, `UC-52` — criterion identity/concurrency, atomic mutation, repo-less discovery, and fail-closed risk classification.

**Design considerations**

- Treat P9-23 as the operational reference fixture and P9-24 as evidence-only promotion work; do not add hidden finalization logic in the gate.
- Require CLI-visible proof of both successful mutations and rejected writes with unchanged durable state.
- Run affected Phase 02/P7 traceability schema/regression checks where criterion/requirement representation changed.

**Non-goals**

- Graph-answer/question policy, repository binding, or agent execution.
- Live-agent/provider evidence.
- Using aggregate success to cover a missing criterion/risk/readiness owner.

#### P9-25 — P7 graph-answer composition adapter

**Invariants to test**

- `P9-25-I1`: The adapter preserves the existing P7 provider's proven states (`answered` / `unavailable`), exact returned sources/provenance, same-namespace/bounded context rules, and explicit non-authority semantics without adding invented provider states.
- `P9-25-I2`: The adapter is read-only with respect to product/requirement truth; graph context cannot itself resolve an issue, finalize a requirement, or answer a human-owned decision.
- `P9-25-I3`: Unavailable/empty/error conditions remain bounded and do not broaden search scope, fabricate context, or mutate planning state.

**Use cases to test**

- `UC-02` / `UC-03` — attempt to answer known product facts before asking the human.
- `UC-20` — supplier API facts are not fabricated when graph context is unavailable.
- `UC-46` — graph provider returns answered context that Phase 09 may later classify as partial.
- `UC-47` — graph provider unavailable remains explicitly unavailable.

**Design considerations**

- Keep provider DTO compatibility exact so P7 remains independently testable/replaceable.
- Pass exact current issue/affected refs as bounded query context without exposing broader graph authority than P7 permits.
- Record which exact graph-answer result/version was consumed by downstream classification.

**Non-goals**

- Classifying sufficiency/conflict; P9-26 owns that.
- Asking a human question.
- Extending P7 graph traversal or authorization policy.

#### P9-26 — Graph-context sufficiency/conflict classifier

**Invariants to test**

- `P9-26-I1`: Given an exact issue and exact graph-answer sources, classification yields one closed Phase 09 state: `sufficient`, `partial`, `conflicting`, `insufficient`, or `human-decision`.
- `P9-26-I2`: `answered` from P7 is never automatically equivalent to `sufficient`; conflicting or incomplete returned sources remain visible in reasons/provenance.
- `P9-26-I3`: `human-decision` is reserved for questions whose answer belongs to named human authority rather than missing factual retrieval.

**Use cases to test**

- `UC-02` / `UC-07` — existing facts may partially narrow but not fully answer user/latency ambiguity.
- `UC-15` — policy-sensitive human choice is not converted into a graph fact.
- `UC-46` — provider answered, Phase 09 classifies partial.
- `UC-47` — provider unavailable maps to bounded insufficient/no-usable-context behavior, not fabrication.

**Design considerations**

- Keep the classifier deterministic/policy-bound over exact inputs wherever possible; if a model signal is later permitted, it remains non-authoritative input to a deterministic disposition.
- Include ordered reason codes so P9-27 can make policy decisions without parsing prose.
- Distinguish source conflict from source insufficiency because the downstream question/block behavior differs.

**Non-goals**

- Resolving the conflict.
- Applying a default or asking a question.
- Changing the P7 provider contract.

#### P9-27 — Deterministic ambiguity disposition policy

**Invariants to test**

- `P9-27-I1`: Every current issue/classification resolves to exactly one allowed disposition: explicit safe default, bounded more-analysis, ask-human, block, or reject.
- `P9-27-I2`: `ask-human` is selected only when the issue is material, no authorized safe default resolves it, the answer belongs to named human authority, the question can be bounded, and affected downstream scope is known.
- `P9-27-I3`: Non-material uncertainty cannot block merely because confidence is low, while material/policy-sensitive uncertainty cannot be silently defaulted.

**Use cases to test**

- `UC-07` — vague performance target asks rather than invents threshold.
- `UC-11` — declared low-risk default applies without unnecessary question.
- `UC-12` / `UC-15` / `UC-23` — policy-sensitive issues require human/block paths.
- `UC-20` — missing external API contract may select bounded discovery rather than fabricated implementation.

**Design considerations**

- Encode disposition policy/version explicitly and make it an exact downstream input.
- Keep disposition separate from issue state so policy reevaluation can change the action without rewriting historical issue facts.
- Include a bounded reason/affected-gates payload suitable for clarification creation or readiness blockers.

**Non-goals**

- Formatting or batching questions.
- Applying human answers.
- Model-driven open-ended planning sessions.

#### P9-28 — Semantic question-equivalence key

**Invariants to test**

- `P9-28-I1`: Differently worded questions targeting the same canonical decision/field, affected identities, answer domain, and policy version produce the same semantic key.
- `P9-28-I2`: Questions with materially different affected targets, answer domains, or governing policy versions do not collide merely because their prose is similar.
- `P9-28-I3`: The semantic key complements existing `clarification-request.questionId`; it does not replace durable question identity/history.

**Use cases to test**

- `UC-13` — independent questions remain independently keyed.
- `UC-14` — dependency-ordered downstream questions do not collapse into their prerequisite.
- `UC-16` — superseded/stale question identity remains historical.
- `UC-48` — equivalent reworded question is suppressed.

**Design considerations**

- Canonicalize stable logical decision targets separately from exact versions where policy wants successor continuity; include exact versions where stale-answer protection requires them.
- Store the key in a namespaced clarification extension or deterministic companion index, not a second question table.
- Version the key algorithm so future canonicalization changes do not corrupt historical equivalence.

**Non-goals**

- Natural-language semantic search over all historical questions.
- Automatically deciding that an answered old question applies to materially changed current scope.
- Replacing question IDs.

#### P9-29 — Question ordering, batching, budget, and duplicate suppression

**Invariants to test**

- `P9-29-I1`: Dependency-linked questions are ordered so prerequisites are asked/resolved before dependent questions are emitted.
- `P9-29-I2`: A batch contains only questions proven independent under the current issue/dependency graph and never exceeds the adopted batch/question budget.
- `P9-29-I3`: Current answered/unresolved semantic equivalents suppress duplicate questions; stale/superseded answers are not silently reused as current truth.

**Use cases to test**

- `UC-13` — independent user population / identifier source / remote access may be batched only if no dependency links exist.
- `UC-14` — tenancy/external-user question precedes storage/notification/deployment questions.
- `UC-16` — stale answer cannot satisfy current question.
- `UC-48` — reworded duplicate is suppressed.

**Design considerations**

- Prioritize by blocked work, risk, irreversibility, and information value using explicit deterministic weights/order.
- Persist rationale/affected gates per question so batching does not erase why each question exists.
- Make budget exhaustion a structured state (summarize/block/request planning session) rather than silently dropping remaining issues.

**Non-goals**

- Generating final question prose with a model.
- Answering questions.
- Broad conversational memory outside exact current artifacts.

#### P9-30 — Structured-answer application mappings

**Invariants to test**

- `P9-30-I1`: Each supported structured answer format/choice has an explicit mapping to a bounded set of permitted successor fields/artifacts and named authority requirements.
- `P9-30-I2`: An answer cannot mutate fields outside its declared mapping even if free-form rationale text requests additional changes.
- `P9-30-I3`: Human answer provenance is preserved independently from the derived successor mutation so later review can distinguish what the human said from what the system applied.

**Use cases to test**

- `UC-02` — structured user-population answer updates the product boundary only in the declared field set.
- `UC-05` — sync-choice answer resolves the bounded contradiction target.
- `UC-08` — v1-boundary change answer creates explicit scope successor rather than hidden requirement mutation.
- `UC-15` — human answer conflicting with policy is recorded but mapping does not bypass policy block.

**Design considerations**

- Start with narrow enums/booleans whose application semantics are unambiguous; expand formats only with dedicated mappings/tests.
- Bind mappings to question semantic keys/policy versions so stale answer formats cannot be applied to changed questions.
- Use mutation plans where one accepted answer must atomically create a successor plus resolution relationships/receipts.

**Non-goals**

- Interpreting free text; P9-32 owns that.
- Granting the human answer authority beyond the fields/decision domain they are authorized to decide.
- General workflow scripting.

#### P9-31 — Structured human-answer application

**Invariants to test**

- `P9-31-I1`: Only a correctly attributed authorized human answer targeting the current exact clarification/question/version may trigger the declared structured successor mapping.
- `P9-31-I2`: Wrong-human, wrong-product, wrong-question, stale/superseded, duplicate-conflicting, or agent-origin answers are rejected without mutation.
- `P9-31-I3`: Successful application is idempotent, creates immutable successor/history, satisfies/reconciles only the intended wait/question, and preserves exact human answer provenance.

**Use cases to test**

- `UC-15` — conflicting-with-policy answer remains recorded/blocking rather than silently applied beyond policy.
- `UC-16` — stale/replayed answer rejected.
- `UC-38` — authorized scope answer creates bounded successor and downstream reevaluation.
- Existing P8 human-answer-successor behavior reused as the operational baseline.

**Design considerations**

- Compose existing P8 human-attribution/stale-reference protections instead of reimplementing identity checks.
- Use CAS/mutation plans for successor application and resolution links.
- Return structured current-question/current-target references on rejection so the operator can recover deterministically.

**Non-goals**

- Free-text interpretation.
- Answering on behalf of humans.
- Automatically accepting policy exceptions.

#### P9-32 — Free-text answer interpretation as proposal

**Invariants to test**

- `P9-32-I1`: Exact human free-text answer is persisted first and remains the authoritative human statement; any normalized interpretation is a separate proposal with producer/profile/context provenance.
- `P9-32-I2`: The interpretation proposal cannot directly mutate product boundary, requirement, risk, architecture, or approval state.
- `P9-32-I3`: Ambiguous/multi-intent interpretation returns bounded alternatives/issues or requests normal finalization rather than choosing silently.

**Use cases to test**

- `UC-03` — human describes a desired productivity outcome in free text; system proposes structured outcome/criterion interpretation.
- `UC-07` / `UC-31` — free-text performance answer is proposed into measurable scenario fields, not silently normalized as fact.
- `UC-15` — policy-conflicting free text remains human input and cannot be transformed into approval.
- `UC-41` — rejected interpretation remains historical and successor exploration is separate.

**Design considerations**

- Keep original answer content and interpretation digest linked but distinct.
- Reuse the proposal/finalization split from requirements/architecture agents.
- If a model is used, execute through the trusted P8 path once repository-bound agent policy permits it; deterministic/manual fixtures should exist first.

**Non-goals**

- Automatic free-text execution.
- Inferring unstated human authority.
- Erasing the original answer after normalization.

#### P9-33 — Targeted readiness dirtying after accepted answers

**Invariants to test**

- `P9-33-I1`: Accepted answer/successor changes mark only readiness targets whose exact cited inputs/dependencies are affected; unrelated targets remain current.
- `P9-33-I2`: Historical readiness evaluations remain immutable and queryable while active projections identify the successor target as dirty/stale until reevaluated.
- `P9-33-I3`: Rejected/stale answers produce no dirty notification because they produce no accepted semantic mutation.

**Use cases to test**

- `UC-38` — external-customer scope change stales identity/privacy/deployment dependents but preserves unrelated artifacts.
- `UC-39` — local-to-hosted decision stales local-only designs/commits.
- `UC-40` — expiring assumption affects only dependents.
- `UC-53` — P7 handoff remains stale until exact projected inputs refresh.

**Design considerations**

- Reuse existing readiness provider/projection dirty-target mechanisms proven in P6/P7.
- Base dirtiness on exact cited inputs/relationship carry policy, not broad product-level “changed” flags.
- Keep notification/reconciliation idempotent.

**Non-goals**

- Implementing a second invalidation graph.
- Eagerly recomputing every downstream artifact automatically.
- Mutating historical readiness receipts.

#### P9-34 — Ambiguity/clarification adversarial fixture suite

**Invariants to test**

- `P9-34-I1`: The fixture suite independently proves graph answered/no-question, graph unavailable, partial, conflicting, human-decision, dependency ordering, independent batching, budget, and duplicate suppression paths.
- `P9-34-I2`: Stale/wrong-human/agent answer attempts are non-mutating, while accepted structured answers cause only declared successors and targeted readiness dirtying.
- `P9-34-I3`: Free-text answer interpretation remains proposal-only and cannot satisfy readiness until normally finalized.

**Use cases to test**

- `UC-13`–`UC-16` — batching, ordering, policy conflict, stale answer.
- `UC-46`–`UC-48` — graph partial/unavailable and equivalent reworded question.
- `UC-38` / `UC-40` — targeted invalidation after accepted answer/assumption change.

**Design considerations**

- Use fresh PostgreSQL and the actual clarification schema/Workflow reconciliation path where applicable.
- Give each composite claim a named audit assertion so one happy-path result cannot mask a failed negative invariant.
- Include teardown/absence checks for waits, questions, successor records, and projections.

**Non-goals**

- Requirement-author agent execution.
- Architecture decisions.
- Live-provider proof.

#### P9-35 — Milestone C promotion gate — graph and clarification semantics

**Invariants to test**

- `P9-35-I1`: Every P9-25–P9-34 graph-context, ambiguity-disposition, question-equivalence/order/budget, human-answer, free-text proposal, and targeted re-evaluation claim is freshly reviewed and owned; no unresolved gap is hidden in the gate.
- `P9-35-I2`: The audit matrix distinguishes deterministic graph/policy owners from any mocked proposal producer and proves human-only answer authority, stale/wrong-human/replay rejection, duplicate-equivalent suppression, and exact dependent dirtying with dedicated owners.
- `P9-35-I3`: Provider-free operator audits use the real CLI/public clarification/graph surfaces to visibly demonstrate graph-before-ask, zero-question resolution, bounded question creation/batching, human answer application, rejection non-mutation, and teardown; any mock-agent audit is a separate script and never contacts a provider.

**Use cases to test**

- `UC-02`, `UC-05`, `UC-07`, `UC-09`, `UC-13`–`UC-16`, `UC-20`, `UC-27`, `UC-38`–`UC-41` — material ambiguity, contradiction, question ordering/batching, stale answers, and targeted invalidation/re-evaluation.
- `UC-46`–`UC-48`, `UC-53` — graph sufficiency/conflict, semantic duplicate questions, answer interpretation, and exact dependent dirtying.

**Design considerations**

- Keep this milestone provider-free: graph-answer authority and human-question policy must be provable independently of model quality.
- If free-text interpretation has a model-shaped adapter, give its fake/mock audit a distinct manifest entry from deterministic answer application; do not make one script switch modes.
- Operator audits should surface the human inbox/question DTOs and exact affected refs/gates without exposing raw lease tokens or hidden model context.

**Non-goals**

- Repository-bound Workflow target creation.
- Live-agent execution.
- Treating model interpretation as the human answer or final product truth.

#### P9-36 — Exact repository/branch binding

**Invariants to test**

- `P9-36-I1`: Binding associates the current product boundary with one exact repository/branch scope through an authorized immutable successor/relationship representation.
- `P9-36-I2`: Repository binding alone does not make product requirements, architecture, design, or P7 eligibility ready.
- `P9-36-I3`: Changing repository/branch binding creates stale code-aware downstream projections while repo-independent product facts remain semantically unchanged unless they cite the binding.

**Use cases to test**

- `UC-19` — existing Rails/PostgreSQL application requires exact repository/snapshot constraints before code-aware design.
- `UC-36` — cross-repository scope remains outside current single-repository execution path.
- `UC-49` / `UC-50` — repo-less discovery allowed, agent request blocked until binding under recommended policy.
- `UC-53` — binding does not bypass P7 freshness checks.

**Design considerations**

- Reuse exact repository/branch identity conventions already consumed by Workflow/P6/P8.
- Keep later base snapshot binding separate from product-level repository disposition if the current runtime distinguishes branch scope from exact commit snapshot.
- Define how repository successor/migration is represented without rewriting the original product intent.

**Non-goals**

- Repository checkout or code inspection.
- Architecture-ready or planned-commit readiness.
- Multi-repository execution support.

#### P9-37 — Repository-bound Phase 09 planning Workflow target/provider

**Invariants to test**

- `P9-37-I1`: The target includes exact repository/branch plus exact current product/requirements readiness inputs and resolves deterministically before any worker/model dispatch.
- `P9-37-I2`: Missing/stale/non-ready product inputs or mismatched repository binding fail closed and prevent target eligibility/claim.
- `P9-37-I3`: Target resolution does not itself create proposals, questions, or semantic product mutations.

**Use cases to test**

- `UC-50` — agent requested before repository binding receives structured blocker.
- `UC-53` — product-level ready does not imply repository-bound eligibility when projected inputs are stale.
- `UC-19` — existing-system constraint remains exact input to the planning target.

**Design considerations**

- Extend/compose the existing WorkflowTarget/provider pattern rather than adding an SDLC-specific queue.
- Include role/profile/capability requirement separately from semantic product readiness.
- Make target identity/versioning stable enough for P8 claim/manifest reconciliation.

**Non-goals**

- Registering the agent role/profile; P9-38.
- Calling a model.
- Generic non-repository Workflow scope unless P9-01 explicitly authorized it.

#### P9-38 — Restricted requirement-author role/profile declaration

**Invariants to test**

- `P9-38-I1`: The role/profile declares only requirement-discovery proposal capabilities and cannot inherit implementation/repository-write/approval capabilities by default.
- `P9-38-I2`: Exact profile version/model chain/system prompt/capability declaration is immutable for an attempt and visible in provenance.
- `P9-38-I3`: Worker claim fails if capability/profile requirements do not match the resolved target.

**Use cases to test**

- `UC-06`–`UC-10` — requirement proposal scope.
- `UC-12` / `UC-23` — role may identify/raise issues but cannot accept risk or compliance authority.
- Adversarial case — agent receives database/repository/approval authority must fail.

**Design considerations**

- Reuse the existing P8 profile registry/declaration schema and worker capability matching.
- Keep requirement-author profile separate from architecture-proposer/implementor/reviewer profiles.
- Treat profile change as a new exact attempt input, not mutable runtime configuration.

**Non-goals**

- Tool registration.
- Requirement finalization.
- General-purpose project-manager role.

#### P9-39 — Trusted profile-bound planning tools

**Invariants to test**

- `P9-39-I1`: Requirement-author manifests expose only trusted allowlisted planning tools whose definitions are registered for the exact profile/role.
- `P9-39-I2`: No tool provides raw database credentials, operator shell, repository write authority, lease mutation, approval, human-answer, or evidence fabrication capability.
- `P9-39-I3`: Unknown/unregistered/profile-mismatched tool requests are rejected before execution and leave no semantic mutation.

**Use cases to test**

- `UC-06`–`UC-10` — agent can submit bounded requirement proposals/questions only.
- `UC-16` — agent cannot use a tool to answer a human clarification.
- `UC-39` authority-negative scenario — no scope widening/finalization/execution tool exists.

**Design considerations**

- Reuse P8 agent-tool registry/descriptors and profile binding rather than passing ad hoc callbacks.
- Prefer tools that submit structured proposals to deterministic services, not direct record mutation primitives.
- Include schema/version on every tool definition so manifest provenance is exact.

**Non-goals**

- General repository browsing/writing tools.
- Direct criterion allocator access.
- Human-approval emulation.

#### P9-40 — Full P8 trust-path session composition

**Invariants to test**

- `P9-40-I1`: Eligible target -> capability-matched claim -> exact attempt manifest -> bounded/redacted context -> profile-bound tools -> restricted session is the only operational path used for the requirement-author role.
- `P9-40-I2`: Manifest/context/tool/profile digests remain attempt-bound and stale target/profile/capability changes prevent reuse of the old session authority.
- `P9-40-I3`: Context construction exposes only declared exact product/requirement/issues/graph inputs and does not leak database credentials, raw leases, or unrelated repository state.

**Use cases to test**

- `UC-50` — no claim/session before repository-bound target exists.
- `UC-06`–`UC-10` — bounded requirement context reaches the role.
- `UC-55` — fake-provider/full Workflow proof is distinguished from live-provider proof.

**Design considerations**

- Exercise the same P8 claim/manifest/restricted-session components used by existing real-agent fixtures.
- Define context size/redaction/bounded source selection as deterministic host behavior.
- Ensure retries/successors create new attempts/manifests rather than mutating prior attempt context.

**Non-goals**

- Requirement proposal semantics themselves; P9-41.
- Repository modification.
- Live-provider promotion.

#### P9-41 — Fake-provider requirement proposal through full Workflow boundary

**Invariants to test**

- `P9-41-I1`: Fake provider runs through the full trusted session/tool boundary and can produce only schema-valid proposal/question outputs allowed by its manifest.
- `P9-41-I2`: Proposal persistence/finalization occurs only after deterministic Phase 09 validation/authority checks; model return text/finish reason is not product truth or evidence.
- `P9-41-I3`: Invalid/malformed/out-of-scope proposal is rejected without semantic mutation while attempt/session provenance remains observable.

**Use cases to test**

- `UC-06` — observable criterion proposal.
- `UC-07` / `UC-09` — model proposes bounded ambiguity/question instead of inventing targets.
- `UC-10` — compound epic proposed as split requirements rather than one planned commit.
- `UC-55` — fake-provider path passes deterministic composition but does not satisfy live evidence.

**Design considerations**

- Use deterministic fake responses for repeatable authority/tool-boundary proof.
- Separate attempt output record from accepted/finalized requirement successor.
- Record exact profile/model placeholder/tool/context provenance even for fake-provider fixtures.

**Non-goals**

- Proving real model quality.
- Live-provider network execution.
- Direct finalization by the agent.

#### P9-42 — Requirement-agent authority-negative controls

**Invariants to test**

- `P9-42-I1`: Agent cannot submit a human answer, approve risk/architecture, finalize requirements, allocate criterion IDs, widen product/repository scope, or create execution authority.
- `P9-42-I2`: Attempts to bypass target/profile/capability/tool restrictions fail closed and do not mutate protected state.
- `P9-42-I3`: Agent self-review/model assertions/finish reasons cannot satisfy evidence, acceptance, readiness, or promotion gates.

**Use cases to test**

- `UC-15` / `UC-16` — agent cannot override human/policy/stale-answer controls.
- `UC-23` — high-impact domain cannot auto-dispatch/finalize through agent output.
- `UC-50` — agent request before repository binding cannot bypass target/profile/capability prerequisites.
- Required adversarial catalog cases for agent authority/evidence.

**Design considerations**

- Prefer negative tests at tool/manifest/service boundaries rather than relying only on prompt instructions.
- Include read-after-rejection assertions on every attempted protected mutation.
- Keep authority matrix machine-readable so later roles inherit explicit deny-by-default behavior.

**Non-goals**

- Assessing model helpfulness or prose quality.
- Human approval UX.
- Architecture proposal role controls; P9-46 covers that role.

#### P9-43 — Repository-bound progressive requirement-discovery loop

**Invariants to test**

- `P9-43-I1`: One complete loop can progress proposal -> graph/disposition -> clarification when needed -> human answer -> exact successor/re-evaluation -> current finalized requirement without bypassing any authority boundary.
- `P9-43-I2`: No-question path proceeds only when graph/default/policy makes the ambiguity non-material or resolved under declared rules; the agent cannot suppress a required question.
- `P9-43-I3`: Every successor/clarification/readiness result cites exact inputs and stale prior attempts/questions remain historical/non-current.

**Use cases to test**

- `UC-02` or `UC-07` — one material ambiguity produces one targeted question and reevaluation.
- `UC-11` — safe default path proves no unnecessary question.
- `UC-16` — stale answer branch rejects correctly.
- `UC-46` — partial graph context narrows the human question.

**Design considerations**

- Keep this loop narrow: one bounded product/requirement fixture, one role, one clarification cycle.
- Drive the loop through existing durable wait/successor/reconciliation mechanisms where agent participation requires them.
- Treat this as integration proof of prior steps, not the place to add missing semantics.

**Non-goals**

- Architecture selection/design.
- Multiple independent question batches at agent scale if P9-34 already proves batching deterministically.
- P7 decomposition or code execution.

#### P9-44 — Milestone D promotion gate — trusted requirement-agent entry **(LIVE REQUIRED)**

**Invariants to test**

- `P9-44-I1`: Every P9-36–P9-43 repository binding, target/readiness, profile/capability, trusted-tool, manifest/session, fake-provider proposal, authority-negative, and progressive-discovery claim has fresh dedicated proof and no runtime repair is performed in the gate.
- `P9-44-I2`: Two different audit owners exist: a provider-free mock/fake requirement-agent audit that runs under `npm run audit:log-all`, and a live requirement-author audit that runs only when `npm run audit:log-all --allow-live-agents` enables live-agent entries; neither script conditionally changes from mock to live behavior.
- `P9-44-I3`: Promotion requires successful live evidence that a real bounded requirement-author session can claim an eligible target, consume the pinned/redacted manifest context, use only allowed tools, propose bounded requirements/clarification, and remain unable to finalize/approve/answer/dispatch; without live evidence the milestone is `BLOCKED`/`NOT PROVEN`, not `PASS`.

**Use cases to test**

- `UC-02`, `UC-06`, `UC-07`, `UC-09`, `UC-10`, `UC-14`, `UC-16`, `UC-19` — live requirement discovery over exact repository/product context.
- `UC-50`, `UC-54`, `UC-55` — repository-bound agent eligibility, manifest/tool authority containment, and truthful fake-vs-live evidence classification.

**Design considerations**

- Suggested separate manifest owners: `audit.phase9.requirement-agent-mock` and `audit.phase9.requirement-agent-live`; exact names may follow repository conventions, but the ownership must remain distinct.
- The live audit must record provider/model/profile declaration/configuration/run provenance and bounded telemetry while redacting credentials, raw lease capabilities, and unrestricted transcript content.
- Operator output should show queue/readiness, claim/attempt/lease lifecycle, safe manifest metadata, tool attempts/results, persisted proposal/question records, human wait/resume where exercised, and strict cleanup/absence.

**Non-goals**

- Architecture planning or code implementation.
- Making the mock audit depend on network credentials.
- Allowing a successful model response or `finishReason` to substitute for durable validated graph state.

#### P9-45 — Architecture-driver scenario structure

**Invariants to test**

- `P9-45-I1`: Every architecture driver cites exact current requirement/risk inputs and states the quality/risk/operability scenario it constrains without selecting a technology.
- `P9-45-I2`: Driver fields needed for later comparison are explicit and addressable: stimulus/context, affected behavior/quality, measurable or reviewable response, assumptions, and unresolved measurement gaps where applicable.
- `P9-45-I3`: Stale requirement/risk successors make dependent driver evaluations stale; unrelated driver scenarios remain current.

**Use cases to test**

- `UC-17` — local-first/small-data/backup/maintainability drivers.
- `UC-18` — availability/elasticity/cost/latency trade-off scenarios.
- `UC-21` / `UC-22` — privacy/authorization facts create architecture-relevant drivers.
- `UC-24` / `UC-31` — durability and measurable performance scenarios.

**Design considerations**

- Start with nested/addressable driver entries on an architecture decision/design context unless independent lifecycle/reuse clearly requires first-class driver records.
- Keep driver identity separate from architecture options so multiple options can be evaluated against the same exact driver set.
- Preserve unresolved quantitative targets as explicit issues rather than inventing thresholds.

**Non-goals**

- Choosing technology.
- Implementing architecture readiness.
- Creating implementation work packages/planned commits.

#### P9-46 — Restricted architecture-proposal role/profile/tools

**Invariants to test**

- `P9-46-I1`: Architecture-proposer profile is distinct from requirement-author and implementor profiles and exposes only proposal/analysis tools appropriate to current exact architecture inputs.
- `P9-46-I2`: The role cannot select/finalize a technology decision, accept risk, answer human questions, mutate repository code, or dispatch work.
- `P9-46-I3`: Tool/profile/capability mismatch fails before session execution through the existing P8 trust path.

**Use cases to test**

- `UC-17` / `UC-18` — compare options/trade-offs without autonomous selection.
- `UC-19` — existing Rails/PostgreSQL constraint cannot be ignored by a greenfield proposal.
- `UC-20` — unknown supplier API contract remains a discovery blocker rather than fabricated detail.
- `UC-23` — high-impact domain cannot be auto-architected past required human authority.

**Design considerations**

- Reuse P8 profile/tool registration and attempt manifest machinery exactly as in Milestone D.
- Context should include exact requirements, risk state, drivers, repository constraints if bound, and relevant graph context—no broad repository write access.
- Keep required-spike proposal ability separate from spike execution authority.

**Non-goals**

- Architecture finalization.
- System/component design persistence.
- Live-provider promotion by itself.

#### P9-47 — Architecture decision proposal

**Invariants to test**

- `P9-47-I1`: Every proposal uses existing `decision` architecture/technology kinds and includes exact source refs, alternatives, trade-offs/consequences, assumptions, rejected/less-suitable alternatives when known, and required validation/spikes.
- `P9-47-I2`: Proposal cannot claim a selected/final status unless the separate authorized selection service applies it.
- `P9-47-I3`: Missing material driver coverage or fabricated external facts yields an incomplete proposal/issue rather than a silently complete architecture decision.

**Use cases to test**

- `UC-17` — SQLite/files/hosted DB comparison against declared drivers.
- `UC-18` — availability/cost/latency trade-offs.
- `UC-19` — existing technology constraint is preserved.
- `UC-20` — unsupported external dependency creates required discovery/spike.

**Design considerations**

- Reuse the audited `decision` alternatives/consequences/status fields; add Phase 09 extension fields only for gaps such as explicit driver refs/spike refs.
- Keep option generation provenance distinct from the eventual selection authority.
- Represent “no safe decision yet” as an incomplete proposal with blockers, not as an arbitrary default option.

**Non-goals**

- Selecting the winning option.
- Proving an option works in production.
- Generating detailed component/interface design.

#### P9-48 — Architecture selection/finalization service

**Invariants to test**

- `P9-48-I1`: Only the adopted policy or named authorized human may select/finalize an architecture decision under the conditions allowed by P9-01.
- `P9-48-I2`: Selection validates exact current product/requirement/risk/driver/proposal versions and uses CAS so stale decisions cannot be finalized over newer inputs.
- `P9-48-I3`: Required unresolved spike, material trade-off requiring human choice, policy conflict, or high-risk review requirement blocks finalization without mutation.

**Use cases to test**

- `UC-17` — low-risk option may be selected only under authorized policy/human rules.
- `UC-18` — material cost/availability trade-off requires human authority when policy cannot choose.
- `UC-23` — high-impact domain requires explicit human/policy gate.
- `UC-39` — technology decision change creates successor and stales exact dependents.

**Design considerations**

- Reuse immutable `decision` successors/status semantics and normal SDLC mutation façades.
- Persist selection authority and rationale separately from proposer provenance.
- Make spike/result inputs exact and current if policy requires them before selection.

**Non-goals**

- Executing validation spikes.
- Creating design-spec automatically from a selected decision.
- Risk acceptance outside the named authority domain.

#### P9-49 — Product-level architecture-ready evaluator

**Invariants to test**

- `P9-49-I1`: Architecture readiness cites exact current requirements-ready result, risk state, architecture drivers, required decisions, required spike outcomes, and governing policy/evaluator versions.
- `P9-49-I2`: Missing/unselected/stale decision, unresolved required spike, risk-review blocker, conflicting current inputs, or stale requirements yields fail-closed non-ready state.
- `P9-49-I3`: Ready means architecture inputs are sufficient for downstream design under policy; it does not mean implementation is planned, tested, approved for execution, or evidenced.

**Use cases to test**

- `UC-17` / `UC-18` — architecture choices/trade-offs reach ready only after authorized selection.
- `UC-20` — unknown external API can block architecture readiness when material.
- `UC-21`–`UC-23` — privacy/security/high-impact blockers.
- `UC-39` — changed technology selection stales old architecture-ready result.

**Design considerations**

- Follow existing readiness-provider patterns: exact input digest, ordered reason codes, immutable evaluation/projection.
- Do not reuse repository-scoped planned-commit readiness vocabulary as if it were product-level architecture readiness.
- Dirty only dependents whose exact inputs changed.

**Non-goals**

- Component/system design completeness.
- Test-strategy readiness.
- P7 eligible-scoped-work.

#### P9-50 — Pre-commit design representation (`design-spec`) decision/schema

**Invariants to test**

- `P9-50-I1`: If approved, `design-spec` is explicitly pre-commit and does not require `plannedCommit`, exact base snapshot, or the existing commit-scoped `design-brief` fields.
- `P9-50-I2`: Existing `design-brief` schema/semantics remain unchanged and compatible; Phase 09 cannot reinterpret old design briefs as product/system design specs.
- `P9-50-I3`: New schema and relationship definitions are closed, versioned, endpoint-compatible, and use deliberate carry policies across product/requirement/decision successors.

**Use cases to test**

- `UC-25`–`UC-28` — system context, components, interfaces, and state transitions need durable pre-commit design.
- `UC-32` / `UC-38` — upstream change stales only affected design specs.
- `UC-52` — system design persists without planned commit; later commit design remains separate.
- `UC-45` — relationship endpoint governance for the new type.

**Design considerations**

- Prefer one `design-spec` family with addressable nested system/component/interface/state sections before proliferating logical types.
- Define exact source refs and readiness-critical fields in the schema rather than opaque prose alone.
- Decide how later P7 commit-scoped `design-brief` derives from/currently cites the design-spec without conflating authorities.

**Non-goals**

- First-class component records unless explicitly approved here.
- Planned-commit/base-snapshot design exploration.
- Repository code modification.

#### P9-51 — System context, trust boundary, and data-flow proposal

**Invariants to test**

- `P9-51-I1`: Design proposal identifies actors, external systems, system boundary, trust/ownership boundaries, data flows, failure boundaries, and exact requirement/decision sources.
- `P9-51-I2`: Unknown external authority, interface ownership, data classification, or material data flow remains an explicit issue/blocker rather than fabricated design detail.
- `P9-51-I3`: Proposal remains non-authoritative until normal design-spec finalization policy applies; model output alone cannot make a design current.

**Use cases to test**

- `UC-20` — supplier API unknowns remain explicit.
- `UC-21` — customer data flows/retention/access questions influence design.
- `UC-25` — browser/API/database/payment/email system and trust boundaries.
- `UC-52` — pre-commit system design distinct from commit design.

**Design considerations**

- Use addressable IDs for actors/external systems/flows so later obligations/tests can cite precise design elements.
- Keep diagrams optional/presentation-level; authoritative semantics must be representable in structured fields.
- Preserve exact selected architecture decisions as sources, not duplicated free-text rationale.

**Non-goals**

- Detailed endpoint schemas/state machines; P9-54.
- Security compliance proof.
- External-provider API invention.

#### P9-52 — Security, privacy, and operability obligation derivation

**Invariants to test**

- `P9-52-I1`: Exact product/risk/requirements/design facts deterministically or proposal-boundedly produce addressable security/privacy/operability obligations linked back to their sources.
- `P9-52-I2`: Each material obligation is representable as a requirement/design constraint and/or planned verification obligation; merely naming a framework/control does not satisfy it.
- `P9-52-I3`: Missing required identity, authorization, retention, deletion/export, encryption/audit, recovery, or observability facts remain issues/gate blockers under policy.

**Use cases to test**

- `UC-21` — personal data lifecycle obligations.
- `UC-22` — role/resource ownership/denial/identity-source obligations.
- `UC-23` — high-impact domain remains human/policy constrained.
- `UC-24` — durability/idempotency/recovery/observability.
- `UC-30` — security verification coverage without compliance claim.

**Design considerations**

- Reuse requirement/test/design-spec contracts rather than creating parallel “security artifact” systems unless independent lifecycle proves necessary.
- Store any adopted framework/version as policy/source metadata, not evidence of compliance.
- Make obligations addressable so P9-58 can map them to tests.

**Non-goals**

- Certifying compliance.
- Running security tests.
- Accepting risk or privacy decisions on behalf of humans.

#### P9-53 — Nested component responsibility/dependency allocation

**Invariants to test**

- `P9-53-I1`: Each component entry has stable addressable identity within the design spec, clear responsibility, owned data/state, interfaces, dependencies, failure behavior, observability, and requirement/obligation mappings as applicable.
- `P9-53-I2`: Dependency direction is explicit and cycles/incoherent responsibility overlap are detected/reported rather than hidden in prose.
- `P9-53-I3`: No first-class `component` record/schema is introduced unless P9-50 explicitly approved that expansion.

**Use cases to test**

- `UC-26` — account/order/reporting/notification responsibilities.
- `UC-35` — circular dependency detection informs design before work decomposition.
- `UC-21` / `UC-22` — privacy/authz obligations map to the owning components.

**Design considerations**

- Prefer nested IDs that remain stable across non-semantic reorderings of the document.
- Define component dependency graph separately from repository module paths; physical mapping can occur later after repository inspection.
- Keep cross-cutting concerns traceable without creating a “god component.”

**Non-goals**

- Creating work items/planned commits per component.
- Selecting source-code directories/classes.
- Generic graph-cycle infrastructure beyond design validation.

#### P9-54 — Detailed interface/state/error/failure/observability design

**Invariants to test**

- `P9-54-I1`: Material interfaces define versioning/contract shape, authorization expectations, success/error behavior, ownership, and unresolved fields explicitly enough for later test/work planning.
- `P9-54-I2`: Stateful behavior defines legal/illegal transitions, authority, idempotency/duplicate handling, compensation/recovery where applicable, and observable failure conditions.
- `P9-54-I3`: Unresolved material interface/state/error questions propagate as exact planning issues and prevent design readiness when policy marks them blocking.

**Use cases to test**

- `UC-27` — mobile/backend contract cannot invent REST/GraphQL/events/auth.
- `UC-28` — order lifecycle legal/illegal transitions and partial refund/cancellation ambiguity.
- `UC-20` — external API unknown contract remains issue.
- `UC-24` — crash durability/recovery/observability design.

**Design considerations**

- Keep design detail technology-appropriate but source-traceable; do not over-specify implementation mechanics before repository constraints are known.
- Use nested addressable interface/state IDs for test mapping.
- Distinguish expected business errors, dependency failures, retryable failures, and invariant violations where material.

**Non-goals**

- Implementing the interfaces/state machine.
- Creating test evidence.
- Planned-commit checkpoints.

#### P9-55 — Product-level design-strategy-ready evaluator

**Invariants to test**

- `P9-55-I1`: Readiness cites exact architecture-ready result, current design-spec, blocking planning issues, required security/privacy/operability obligations, and policy/evaluator versions.
- `P9-55-I2`: Missing material trust boundary, interface/error/state behavior, unresolved external dependency, unmapped required obligation, stale architecture/design input, or blocking issue yields non-ready with bounded reasons.
- `P9-55-I3`: Design-strategy-ready does not imply test-strategy-linked, scoped-work eligibility, planned-commit readiness, or implementation evidence.

**Use cases to test**

- `UC-25`–`UC-28` — system/component/interface/state completeness.
- `UC-21`–`UC-24` — required cross-cutting obligations.
- `UC-32` / `UC-38` — stale design after upstream change.

**Design considerations**

- Keep the evaluator product-level and repository-independent except for exact constraints deliberately included after binding.
- Reuse exact-input readiness/projection patterns and targeted dirtying.
- Define “sufficient detail” by explicit required fields/obligations, not model confidence.

**Non-goals**

- Test coverage evaluation.
- P7 eligible-scoped-work.
- Commit-scoped design brief generation.

#### P9-56 — Architecture/system-design fixture suite

**Invariants to test**

- `P9-56-I1`: Fixtures independently prove competing technology options, required spike, external API unknown, authz/privacy obligations, state transitions, and stale-upstream behavior.
- `P9-56-I2`: Upstream successor invalidation is precise: affected design/readiness becomes stale while an unrelated design branch remains current.
- `P9-56-I3`: No fixture treats an architecture proposal, framework citation, or design prose as human selection, compliance evidence, or implementation evidence.

**Use cases to test**

- `UC-17`–`UC-28` — architecture through detailed design catalog.
- `UC-32`, `UC-38`, `UC-39` — stale design/architecture and precise invalidation.
- `UC-45` / `UC-52` — relationship/schema separation for new design type.

**Design considerations**

- Use a small set of purpose-built fixtures rather than one huge scenario so failures identify the owning seam.
- Include at least one unaffected-branch assertion for precise invalidation.
- Exercise actual decision/design schemas and relationship definitions in PostgreSQL.

**Non-goals**

- Test-strategy mapping.
- P7 decomposition.
- Live-provider model-quality proof.

#### P9-57 — Milestone E promotion gate — architecture and product/system design **(LIVE REQUIRED)**

**Invariants to test**

- `P9-57-I1`: Every P9-45–P9-56 driver/architecture proposal/finalization/readiness/design-spec/security/privacy/operability/component/interface/state/error claim has fresh dedicated proof and any defect is routed back to its owning row.
- `P9-57-I2`: Separate provider-free mock architecture-agent and live architecture-agent audits exist; the mock owner is part of default `audit:log-all`, while the live owner is selected only by `--allow-live-agents` and cannot be satisfied by replaying mock output.
- `P9-57-I3`: Promotion requires live proof that a real restricted architecture-proposal role consumes exact current drivers/requirements/risk/repository context and produces bounded alternatives/trade-offs/assumptions/spikes without selecting technology or bypassing human/policy authority; deterministic design/readiness/operator audits must also pass independently.

**Use cases to test**

- `UC-17`–`UC-23`, `UC-25`–`UC-28`, `UC-38`, `UC-39` — architecture choices, external dependency uncertainty, security/privacy/high-impact gates, system boundaries, components/interfaces/state, and stale decisions.
- `UC-54`, `UC-55`, `UC-56` — authority containment, honest evidence tiers, and design-spec/design-brief separation.

**Design considerations**

- Suggested separate manifest owners: `audit.phase9.architecture-agent-mock` and `audit.phase9.architecture-agent-live`.
- Live evidence proves the agent proposal path only; architecture selection/finalization, risk acceptance, design readiness, and relationship persistence remain deterministic/human governed and need their own operator evidence.
- CLI audits should show decision alternatives/consequences, exact source refs, required spikes/blockers, design-spec structures, readiness failures after stale successors, and unaffected-branch preservation.

**Non-goals**

- Test-plan generation or planned-commit decomposition.
- Treating a live architecture proposal as an approved architecture decision.
- Hiding absent live evidence behind deterministic design fixture success.

#### P9-58 — Initial test-strategy mapping contract

**Invariants to test**

- `P9-58-I1`: Mapping source identities are exact current requirement criterion/invariant IDs plus exact design/security/privacy/operability obligation refs where applicable.
- `P9-58-I2`: A mapping distinguishes planned verification intent from executed evidence; no planned test step can satisfy an acceptance criterion by existence alone.
- `P9-58-I3`: Unmapped required criterion/invariant/obligation is observable as a coverage gap rather than silently ignored.

**Use cases to test**

- `UC-29` — derive addressable tests/steps from criteria.
- `UC-30` — security/privacy obligations require verification mapping.
- `UC-31` — NFR test mapping requires dataset/environment/operation/threshold/measurement method.
- `UC-44` — retained criterion ID still requires exact mapping refresh after requirement successor.

**Design considerations**

- Reuse existing `test-case` and nested step identities plus P7 traceability/coverage vocabulary.
- Decide whether design obligations map directly to tests or first materialize as requirement/invariant entries; keep one authoritative path per obligation.
- Preserve policy/version governing required coverage.

**Non-goals**

- Running tests.
- Recording execution evidence.
- Implementing a second coverage evaluator.

#### P9-59 — Bounded test-case/test-step proposal/finalization and restricted test-planner path

**Invariants to test**

- `P9-59-I1`: Test proposals/finalization use existing Phase 02 test-case/step validation and exact criterion/invariant references; malformed/unknown references fail before persistence.
- `P9-59-I2`: Proposal producers cannot finalize tests without the adopted authority path, and finalized planned tests remain distinct from execution evidence.
- `P9-59-I3`: Test-case successors preserve immutable history and stale exact mappings are not silently carried as current.
- `P9-59-I4`: Automated test-planner proposals, when enabled, run only through an exact P8 profile/capability/manifest/restricted-session path with trusted proposal tools; direct database writes, evidence creation, coverage authority, and test finalization are unavailable to the agent.

**Use cases to test**

- `UC-29` — observable test derivation.
- `UC-30` — security verification obligations become test plans without compliance claims.
- `UC-31` — measurable NFR test details.
- `UC-32` — stale test/design after upstream change.
- `UC-54` / `UC-55` — agent authority containment and truthful mock/live evidence for automated test generation.

**Design considerations**

- Compose existing planning mutation commands/services rather than a Phase 09-specific test persistence layer.
- For automated agentic test generation, register a dedicated restricted test-planner role/profile and trusted proposal tools through the existing P8 manifest/session boundary; the agent proposes only, while deterministic/human authority finalizes.
- Keep generated test prose bounded by exact source refs and addressable step IDs.
- Record proposal provenance separately from finalization authority.

**Non-goals**

- Test execution/host observation.
- Coverage calculation.
- Planned-commit synthesis.

#### P9-60 — Exact P7 traceability materialization/refresh

**Invariants to test**

- `P9-60-I1`: Every traceability mapping cites exact requirement version + stable criterion/invariant ID + exact test-case/step version/ID according to the existing P7 contract.
- `P9-60-I2`: Requirement or test successor makes the old exact mapping stale even if the stable nested criterion/step ID is retained.
- `P9-60-I3`: Refresh creates current mappings without mutating historical mappings, and stale mappings cannot satisfy current coverage/readiness.

**Use cases to test**

- `UC-29` — criterion-to-test mappings.
- `UC-32` — stale evidence/plans after design/requirement change.
- `UC-44` — retained criterion ID does not preserve old exact traceability automatically.
- `UC-53` — stale projected inputs block P7 handoff.

**Design considerations**

- Invoke existing P7 exact-traceability provider/storage contracts; do not recreate mapping semantics.
- Keep mapping refresh deterministic over current exact refs.
- Ensure any design/security obligation linkage used for coverage is represented through the approved P7-compatible path.

**Non-goals**

- Deciding coverage sufficiency.
- Executing tests.
- Treating stable nested IDs as version-independent evidence.

#### P9-61 — Existing P7 policy-aware coverage composition

**Invariants to test**

- `P9-61-I1`: Phase 09 preserves the P7 coverage result vocabulary and semantics: `complete`, `conflicting`, `insufficient`, `unverifiable`, `manual-required`.
- `P9-61-I2`: Stale/conflicting mappings and required manual verification cannot be collapsed into `complete` by Phase 09 convenience logic.
- `P9-61-I3`: Coverage result is non-authoritative evidence planning state; it does not claim tests passed or compliance achieved.

**Use cases to test**

- `UC-29` — uncovered criteria reported.
- `UC-30` — security verification mapping may still be manual-required/unverifiable.
- `UC-31` — vague measurement remains insufficient/unverifiable until specified.
- `UC-32` / `UC-44` — stale mappings degrade current coverage.

**Design considerations**

- Treat P7 coverage provider as authoritative for this evaluation; Phase 09 adapts inputs/consumes outputs only.
- Preserve exact policy/evaluator provenance.
- Define which P7 coverage states are acceptable inputs to P9-62 under adopted product-level policy.

**Non-goals**

- New coverage algorithms.
- Test execution evidence.
- Security certification.

#### P9-62 — Product-level `test-strategy-linked` evaluator

**Invariants to test**

- `P9-62-I1`: The receipt cites exact current requirements/design obligations, traceability maps, P7 coverage result, and governing policy/evaluator versions.
- `P9-62-I2`: Required stale/unmapped/conflicting/unverifiable/manual-required coverage blocks or conditions readiness exactly as adopted policy specifies; Phase 09 does not reinterpret P7 results ad hoc.
- `P9-62-I3`: Ready indicates an adequate planned verification strategy, not executed/passing tests or acceptance evidence.

**Use cases to test**

- `UC-29` / `UC-30` / `UC-31` — functional, security, and NFR strategy linkage.
- `UC-32` / `UC-44` — upstream successor stales readiness until maps/coverage refresh.
- `UC-53` — current test-strategy receipt required for P7 handoff.

**Design considerations**

- Keep this a thin product-level gate over existing P7 mappings/coverage.
- Use exact-input digest/projection patterns consistent with other Phase 09 readiness evaluators.
- Avoid encoding repository execution test results in this product planning receipt.

**Non-goals**

- Duplicating P7 coverage.
- Executing tests.
- P6 planned-commit completion policy.

#### P9-63 — Repository-scoped exact work-item materialization

**Invariants to test**

- `P9-63-I1`: The materialized `work-item` cites exact current repository/branch, scoped product outcome, requirements/criteria, applicable architecture/design, and test-strategy gate inputs in the shape expected by `sdlc.eligible-scoped-work`.
- `P9-63-I2`: Materialization does not create a planned commit, execution package, repository write grant, or readiness result by itself.
- `P9-63-I3`: Cross-repository scope is rejected/deferred under the current single-repository contract rather than flattened into one work item.

**Use cases to test**

- `UC-33` — bounded future planned-commit input begins from coherent scoped work.
- `UC-34` — oversized scope remains decomposable upstream/P7 rather than one commit.
- `UC-36` — cross-repository scope remains blocked from the single-repo path.
- `UC-53` — exact current gate inputs required for P7 eligibility.

**Design considerations**

- Reuse existing `work-item` rather than introducing `work-package` synonym semantics.
- Define how product/design nested IDs are summarized/cited without losing exact upstream refs.
- Keep work-item scope coherent enough for P7 focused decomposition but not prematurely commit-sized.

**Non-goals**

- Planned-commit synthesis.
- P7 eligibility evaluation; P9-64.
- Repository mutation.

#### P9-64 — Existing P7 eligible-scoped-work composition

**Invariants to test**

- `P9-64-I1`: Existing P7 provider/projection remains authoritative for repository-bound scoped-work eligibility and consumes only exact current inputs.
- `P9-64-I2`: Missing/stale/incompatible/unauthorized gate inputs or unanswered blocking child clarifications fail closed; stale old work-item versions cannot remain active/eligible.
- `P9-64-I3`: Upstream changes dirty only dependent scoped-work targets; unaffected work-item projections remain current.

**Use cases to test**

- `UC-33` — coherent scoped work becomes eligible only after exact gates pass.
- `UC-35` — unsafe/cyclic decomposition concern remains blocker before dispatch where represented in scoped-work inputs.
- `UC-53` — product ready is insufficient if repository-bound exact inputs are stale/unauthorized.
- `UC-40` — unrelated non-blocking assumption does not dirty unrelated work.

**Design considerations**

- Avoid wrapping P7 with a second “Phase 09 eligibility” truth; Phase 09 should project inputs and surface P7 result.
- Preserve provider result/reason vocabulary and exact projection history.
- Test dirty-target behavior with at least two work items so precision is observable.

**Non-goals**

- Planned-commit readiness.
- Decomposition algorithm.
- Workflow execution dispatch beyond existing P7 semantics.

#### P9-65 — Full product-discovery handoff fixture

**Invariants to test**

- `P9-65-I1`: One full fixture progresses idea -> boundary -> requirements -> architecture -> design -> test strategy -> repository-bound exact work item -> P7 eligible scoped work using only the authorities defined in prior steps.
- `P9-65-I2`: The fixture contains no Phase 09 service that finalizes planned commits or grants execution authority.
- `P9-65-I3`: Any stale upstream successor before handoff causes the appropriate exact readiness/eligibility result to fail closed until refreshed.

**Use cases to test**

- `UC-01` / `UC-06` / `UC-17` / `UC-25` / `UC-29` — low-risk reference progression across all discovery layers.
- `UC-33` — handoff to bounded work planning.
- `UC-53` / `UC-54` — exact freshness and P7 authority boundaries.

**Design considerations**

- Reuse one low-risk reference application with intentionally simple architecture so the fixture proves composition rather than domain complexity.
- Assert exact provenance chain end to end, including stable criterion IDs plus exact requirement/test versions.
- Make this the boundary where Phase 09 product discovery ends and existing P7 decomposition begins.

**Non-goals**

- P7 decomposer internals.
- P6 planned-commit readiness.
- P8 execution.

#### P9-66 — Milestone F promotion gate — test strategy and P7 scoped-work handoff **(LIVE REQUIRED)**

**Invariants to test**

- `P9-66-I1`: Every P9-58–P9-65 test-strategy/test-case/traceability/coverage/test-strategy-linked/work-item/eligible-scoped-work claim has fresh dedicated evidence; no missing mapping or coverage claim is filled by the promotion step.
- `P9-66-I2`: A dedicated live test-planner audit owner exists and runs only with `--allow-live-agents`. A separate mock/provider-free test-planner owner is optional and is not a promotion prerequisite. Any owner uses the restricted proposal path and deterministic Phase 02/P7 validation/finalization rather than direct database writes.
- `P9-66-I3`: Promotion requires live proof that a real test-planner can generate bounded addressable test-case/step proposals from exact criteria/invariants/design/security obligations while preserving source mappings and lacking evidence/coverage/finalization authority; operator audits independently prove refreshed P7 traceability, coverage semantics, readiness, and exact scoped-work handoff.

**Use cases to test**

- `UC-24`, `UC-29`–`UC-32`, `UC-33`, `UC-38`–`UC-40` — durability/verification planning, test derivation, NFR/security coverage, stale tests, exact scoped work, and targeted refresh.
- `UC-44`, `UC-53`–`UC-55` — atomic test mutations, targeted staleness, authority containment, and fake/live evidence separation.

**Design considerations**

- Required manifest owner: `audit.phase9.test-planner-live`. A dedicated `audit.phase9.test-planner-mock` owner may be added for optional diagnostic/regression coverage but is not required for promotion.
- P9-59 owns the restricted test-planner role/profile/tool path for automated proposals; finalization still composes existing Phase 02 authority and P7 coverage remains authoritative.
- Operator audits should visibly show generated planned tests, exact criterion/step IDs, stale-map refresh, coverage states, test-strategy-linked evaluation, eligible scoped-work projection, rejection reasons, and teardown.

**Non-goals**

- Executing tests or claiming observed test evidence.
- Producing planned commits in Phase 09.
- Letting live agent generation bypass existing criterion/traceability/coverage validators.

#### P9-67 — Existing P7 focused decomposer composition

**Invariants to test**

- `P9-67-I1`: P7 focused decomposer is invoked only for a current exact eligible scoped-work target and its outputs remain proposal-only planned-commit successors/execution-package drafts under existing P7 authority rules.
- `P9-67-I2`: Proposed planned commits preserve exact upstream product/requirement/criterion/design/test provenance required by the existing contract.
- `P9-67-I3`: Oversized/cyclic/incoherent/cross-repository decomposition does not get silently accepted as one executable commit.

**Use cases to test**

- `UC-33` — small bounded planned commit proposal.
- `UC-34` — oversized package decomposes into bounded dependency-ordered proposals.
- `UC-35` — circular dependency blocks/splits rather than dispatches.
- `UC-36` — cross-repository execution remains unsupported.
- `UC-54` — P7 decomposer remains authority-bounded.

**Design considerations**

- Compose existing P7 decomposer rather than forking a P9 version; extend P7 only if a concrete Phase 09 provenance field is truly missing.
- Verify upstream nested IDs survive decomposition without being converted to prose-only references.
- Keep decomposition proposal provenance distinct from planned-commit finalization authority.

**Non-goals**

- Finalizing planned commits.
- Commit-scoped design exploration.
- Executing repository changes.

#### P9-68 — Existing commit-scoped design explorer and P6 readiness composition

**Invariants to test**

- `P9-68-I1`: Existing commit-scoped `design-brief` is created only for an exact planned commit + repository + base snapshot and remains semantically distinct from Phase 09 `design-spec`.
- `P9-68-I2`: Existing planned-commit finalization/P6 readiness remains authoritative; stale/missing requirement/test/design/repository inputs block readiness and Phase 09 cannot override the result.
- `P9-68-I3`: Upstream product/design provenance is preserved into commit design/planned-commit refs without treating product-level readiness as execution readiness.

**Use cases to test**

- `UC-19` — exact existing repository/base constraints.
- `UC-33` / `UC-37` — bounded commit plus migration/rollback requirements.
- `UC-52` — system design versus commit design separation.
- `UC-54` — P7/P6 downstream authority remains intact.

**Design considerations**

- Use existing P7 design explorer and P6 readiness/provider/projection APIs unmodified unless a documented gap is proven.
- Map product-level design-spec refs into commit-scoped investigation sources rather than copying full design as mutable text.
- Include stale-base-snapshot and stale-upstream tests.

**Non-goals**

- New planned-commit schema/readiness evaluator.
- New commit design artifact.
- P8 execution itself.

#### P9-69 — Full deterministic/fake-provider path through P8 execution boundary

**Invariants to test**

- `P9-69-I1`: Where adopted policy permits, the full reference path reaches existing P8 worker/manifest/restricted-session/execution/review boundaries using only finalized current planned commits that passed existing readiness.
- `P9-69-I2`: Host-observed execution/result/evidence remains the only implementation evidence path; model text/finish reason/planning readiness cannot substitute for observed evidence/review.
- `P9-69-I3`: No duplicate Phase 09 lease/runner/session/review/acceptance authority is introduced, and provider-free/fake-provider execution evidence is labeled exactly according to what it proves.

**Use cases to test**

- `UC-33` — eligible bounded planned commit reaches existing execution path.
- `UC-37` — rollback/migration ambiguity blocks before readiness/execution.
- `UC-54` — P7 remains decomposition authority.
- `UC-55` — provider-free reference proof does not satisfy live-provider evidence rows.

**Design considerations**

- Reuse the existing P8 reference fixture topology and host-observation ingestion paths.
- Keep planning-agent fake provider and implementation-agent/live-provider evidence statuses separately attributable.
- Verify final exact refs from product discovery remain traceable through execution result/review records where existing contracts support them.

**Non-goals**

- Claiming real-agent/live-provider proof when disabled.
- Replacing P8 runner/reviewer behavior.
- Expanding multi-repository execution.

#### P9-70 — Milestone G / Phase 09 final promotion gate **(LIVE REQUIRED)**

**Invariants to test**

- `P9-70-I1`: P9-67–P9-69 and every previously promoted milestone are re-reviewed after the final relevant change; every Phase 09 material claim/use-case slice has one strict executable/static owner in the final matrix/manifest, and aggregate success cannot substitute for an orphaned composite invariant.
- `P9-70-I2`: Separate end-to-end fake-provider and live-agent audit owners exist. The fake/provider-free path runs under `npm run audit:log-all`; the live path runs only under `npm run audit:log-all --allow-live-agents`. The final phase cannot be promoted while any required live Milestone D/E/F/G owner is missing, stale, blocked, or failed.
- `P9-70-I3`: Final operator evidence demonstrates the CLI-visible path from idea/product discovery through live-bounded planning proposals, human/policy gates, architecture/design/test strategy, P7 decomposition, commit-scoped design, P6 planned-commit readiness, P8 execution/review where policy allows, targeted invalidation, authority negatives, and strict teardown/absence; model output never substitutes for approval, execution evidence, or independent review.

**Use cases to test**

- Entire `UC-01`–`UC-56` catalog, with an explicit matrix row or justified non-applicability/deferral for each use case.
- Especially `UC-33`–`UC-41` for decomposition/change/recovery and `UC-50`, `UC-54`, `UC-55` for repository/agent/evidence authority boundaries.

**Design considerations**

- Follow the Phase 08 final-gate discipline: inventory all evidence, publish the authoritative matrix/manifest, run matrix/manifest/schema/catalog/help/migration/boundary checks, rerun affected predecessor audits, run provider-free aggregate, then run the explicit live aggregate and capture run provenance.
- Suggested separate final owners: `audit.phase9.full-reference-mock` and `audit.phase9.full-reference-live`; the live owner should exercise the minimum real-agent set needed to prove the promoted autonomous planning/decomposition path without conflating multiple independent live-role claims.
- `npm run audit:log-all` must remain useful and deterministic with no live credentials: it may finish with required live rows visibly `BLOCKED`. `npm run audit:log-all --allow-live-agents` must select the distinct live audit scripts rather than flipping mock scripts into live mode.
- Final status must distinguish `PASS`, `BLOCKED`, `FAILED`, and `NOT PROVEN`, name exact evidence commands/run IDs/dates/revisions, and verify disposable database/Git/session/provider fixture cleanup and absence.

**Non-goals**

- Implementing missing runtime behavior, adding new broad agent authority, or rewriting a failing invariant to make the gate green.
- Automatic merge/push/deployment, unrestricted browser/network/repository/database access, self-review, agent approval/risk acceptance, or treating model assertions as evidence.
- Promoting Phase 09 from provider-free/mock evidence alone when live-required milestone proofs have not run successfully.


## 13. Recommended first implementation milestone

The first implementation milestone should now be **P9-01 through P9-24**, ending with the Milestone B promotion gate and before any planning agent is required.

Its proof target is:

```text
exact human product input
  -> exact source provenance / idempotency
  -> exact product boundary
  -> explicit defaults as attributed assumptions
  -> monotonic product-scoped criterion allocation
  -> exact versioned requirements
  -> typed planning issues
  -> deterministic risk classification/policy
  -> product-level requirements-ready
       OR exact structured blocker
```

This milestone should additionally prove the generic runtime behaviors Phase 09 relies on:

- exact replay vs same-key/different-content conflict;
- concurrent criterion allocation uniqueness;
- CAS rejection of stale finalization;
- atomic mutation-plan rollback;
- exact successor history;
- relationship endpoint/type enforcement;
- appropriate carry/revalidation behavior;
- targeted readiness invalidation only;
- read-after-rejection non-mutation;
- fixture teardown/absence.

A non-promoting checkpoint can be placed after P9-10 if 22 commits is too large as a management milestone, but do not merge the commits merely to reduce the row count.

---

## 14. Additional use cases to add or revise

The original 41-use-case catalog is strong. The audit suggests the following additions/corrections.

| Suggested use case | Required behavior |
| --- | --- |
| **UC-42 — Concurrent criterion allocation** | Two simultaneous allocations against one product never receive the same AC number; stale CAS loser retries from current state; no duplicate requirement/relationship side effects. |
| **UC-43 — Atomic intake compound failure** | Fault in the final relationship/assertion stage rolls back every record candidate in the mutation plan; no partial product boundary is left behind. |
| **UC-44 — Requirement successor retains criterion ID** | Criterion semantic identity may be retained under approved correspondence, but old traceability map remains stale because it cites the old exact requirement version. |
| **UC-45 — Relationship endpoint incompatibility** | Attempting to attach a new planning artifact with an existing predicate whose endpoint allowlist excludes it fails closed; Phase 09 does not bypass relationship governance. |
| **UC-46 — Graph provider answered, Phase 09 says partial** | P7 returns bounded current context; Phase 09 recognizes it does not fully resolve the issue and asks only the missing material question. |
| **UC-47 — Graph provider unavailable** | Phase 09 does not fabricate a fact or broaden graph scope; disposition proceeds with graph state unavailable. |
| **UC-48 — Equivalent reworded question** | Existing unresolved/answered semantic decision key suppresses a differently worded duplicate while retaining the original durable clarification history. |
| **UC-49 — Repo-less deterministic discovery** | Product boundary/requirements/risk may progress without repository under policy; no Workflow agent target or P7 eligibility is fabricated. |
| **UC-50 — Agent requested before repository binding** | Current first-slice policy returns a bounded blocker requiring repository binding (unless the generic Workflow scope-extension decision has been implemented). |
| **UC-51 — Interaction profile successor** | Presentation changes affect future prompts/questions but leave current semantic requirements/architecture/test readiness untouched because no semantic dependency exists. |
| **UC-52 — System design versus commit design** | Pre-commit system design persists without `plannedCommit`; later existing `design-brief` is created only for an exact planned commit/repository/base snapshot. |
| **UC-53 — P7 handoff freshness** | Product-level gates can be ready, but repository-bound P7 eligibility still fails closed if projected exact requirement/design/test inputs are stale or unauthorized. |
| **UC-54 — P7 decomposer remains authority-bounded** | Phase 09 handoff invokes existing P7 decomposer; no P9 service silently finalizes its proposed planned commits. |
| **UC-55 — Provider-free reference proof** | Fake/provider-free full composition may pass deterministic rows, while live-provider rows remain BLOCKED/NOT PROVEN; final promotion does not misreport them. |
| **UC-56 — Live provider evidence supplied later** | Separately authorized live run records its own exact profile/model/tool/context provenance and may satisfy only the live-evidence rows it actually executes. |

### Existing use-case wording that should change

- Any use case saying “graph answer returns conflict/partial” should instead say P7 returns bounded graph context and Phase 09 classifies its sufficiency/conflict.
- Any use case implying broad system design uses current `design-brief` should distinguish pre-commit design from existing commit-scoped design brief.
- Any use case saying Phase 09 “creates work packages/planned commits” should state whether it is **invoking existing P7 decomposition** or introducing genuinely new upstream product-level work items. Default to existing P7.
- The greenfield/no-repository use case should distinguish deterministic product discovery from Workflow-managed agent dispatch.

---

## 15. Open decisions to add before `decisions.md` is closed

The planning memory dump already lists major product-policy decisions. Add the following runtime-specific decisions exposed by the audit:

1. **Product boundary representation:** compatible `feature` evolution, Phase 09 extension, or new logical type?
2. **Raw product intention representation:** reuse exact command/source provenance only, reuse `change-request`, or add a dedicated type?
3. **Planning-issue representation:** new record family versus structured extensions/other reuse; what relationship predicates/endpoints govern it?
4. **Pre-commit design representation:** approve one new `design-spec` family while preserving existing `design-brief` semantics?
5. **Component identity:** nested addressable design entries first, or install a first-class `component` schema now?
6. **Risk representation:** product/boundary structured state/evaluation receipt versus independent record lifecycle?
7. **Criterion correspondence authority:** what exact deterministic/human rule permits an AC ID to survive a requirement successor?
8. **Semantic question key:** extension shape, canonicalization inputs, and whether it is scoped to current affected logical identities or exact versions.
9. **Answer application:** which structured answer formats may deterministically create which successor fields/artifacts?
10. **Repository timing:** may deterministic discovery remain repo-less? (recommended yes.)
11. **Agent timing:** must Phase 09 agents wait for exact repository/branch binding? (recommended first slice yes.)
12. **Generic Workflow scope extension:** explicitly defer or authorize a non-repository planning target; do not leave implicit.
13. **External research:** if allowed later, how are browser/network observations ingested as governed exact sources rather than direct model “facts”?
14. **Live-provider promotion:** which Phase 09 rows require real-provider evidence, and what exact opt-in/environment is authoritative for promotion?

---

## 16. Suggested edits to `planning.md`

Before generating Phase 09 `decisions.md`, `todo.md`, or step files, revise the planning memory dump in these ways:

1. **Add an “Observed runtime baseline” section** based on `audit.log`, including the 91-audit strict run, 88 pass / 0 fail / 3 live-evidence blocks, and the exact established Phase 06–08 capabilities.
2. **Replace “invalidation engine” language** with “exact dependency/readiness/carry-policy composition” and explicitly state that core temporal lifecycle remains authoritative.
3. **Add a runtime representation/reuse matrix** after the conceptual artifact table.
4. **Make `feature` reuse a first-class product-boundary decision** rather than assuming a new type.
5. **Protect existing `design-brief` semantics** and introduce a separate pre-commit design representation decision.
6. **Correct graph-before-ask language** so P7 graph-answer remains a bounded non-authoritative context provider and Phase 09 owns subsequent sufficiency/conflict classification.
7. **State that `clarification-request` is reused**, including its existing question IDs, answer formats, affected refs, blocked gates, batching, and partial-answer lifecycle.
8. **Add semantic question equivalence as the new requirement**, not a new question artifact.
9. **Split product-level readiness from repository-scoped Workflow readiness.**
10. **Add the repository-scope constraint on current Workflow targets** and close the repo-bound-agent vs generic Workflow extension decision before agent steps.
11. **Change the downstream sequence** from “Phase 09 work packages/planned commits” to “Phase 09 eligible scoped work -> existing P7 decomposer/design explorer -> P6 readiness -> P8 execution,” unless a documented gap proves additional decomposition is necessary.
12. **Keep acceptance-criterion allocation upstream**, but state explicitly that it uses core CAS/mutation-plan/idempotency infrastructure and that exact P7 traceability must refresh on requirement successors.
13. **Add relationship endpoint/carry-policy reconciliation** to every new-type decision.
14. **Add explicit security/privacy/operability and test-strategy rows**, while reusing existing requirement/test/traceability/coverage contracts.
15. **Revise the candidate delivery ledger** to the 64-row sequence above or an equivalently granular sequence after representation decisions close.
16. **Add audit evidence truthfulness rules**: provider-free PASS cannot satisfy live-provider rows; blocked promotion stays blocked.
17. **Add the new concurrency, atomicity, relationship-governance, repo-scope, design-scope, and live-evidence use cases** before the decision register is frozen.

---

## 17. Audit-derived evidence anchors for implementation authors

These line ranges in the supplied `audit.log` are particularly useful when writing later Phase 09 step files. They are listed here as navigation anchors, not as substitutes for the authoritative code/tests.

| Area | `audit.log` anchor | What it demonstrates |
| --- | ---: | --- |
| Aggregate configuration | 1–14 | provider live execution disabled; strict 91-audit manifest |
| Generic concurrency | ~2595–2618 | concurrent versioning, exactly one current, atomic CAS |
| P6/P7 exact readiness | ~14524–15600 | hard gates, exact cited inputs, targeted dirty/stale reconciliation |
| P7 exact traceability | ~15714 onward | stable upstream IDs, exact mappings, stale mapping on changed exact requirement |
| Installed relationship definitions | ~16945–17950 | endpoint allowlists, categories, carry policies for key SDLC predicates |
| Requirement schema | ~18882–19080 | typed requirements, acceptance criteria/invariants, repository-scoped optional readiness |
| Feature schema | ~20088 onward | existing product/scope reuse candidate with status/owner/scope/extensions |
| Design-brief schema | ~21425–21680 | exact plannedCommit + repository + baseSnapshot required |
| Decision schema | ~21722 onward | architecture/product/security/technology kinds, alternatives, consequences |
| Clarification schema | ~22242–22456 | stable questions, answer formats, affected refs, blocked gates, partial answers/extensions |
| P7 graph answer | ~22676–22874 | `answered` / `unavailable`, bounded sources, explicit non-authority |
| P7 coverage | ~22947–22980 | complete/conflicting/insufficient/unverifiable/manual-required fail-closed semantics |
| P8 intake | ~23030–23220 | exact raw command provenance, feature product/scope, mutation-plan receipt, replay/conflict |
| P8 clarification target | ~25250 onward | repository-scoped target + role/profile/capability requirements |
| P8 agent clarification | ~27159–27429 | proposal-only question, durable wait, replay, agent-answer rejection |
| P8 human-answer successor | ~27433–27622 | human attribution, stale/wrong-human rejection, successor/reconciliation |
| Core transaction ownership | ~27890–27951 | generic façades; module has no transaction port; core owns UOW |
| Mutation-plan contract | ~28121–28152 | deterministic aliases, one core UOW, rollback on failed stage |
| SDLC installed schema inventory | ~28390–28430 | actual current SDLC logical types; notably no installed `component` schema |
| Temporal lifecycle | ~41340–44698 | carry-policy transitions, append-only history/corrections, atomic failures |
| Aggregate result | 44708–44711 | 88 passed, 0 failed, 3 blocked live-evidence/promotion audits |

---

## 18. Bottom line

The audit strengthens the Phase 09 direction while narrowing what Phase 09 should actually build.

The product-discovery concepts are still needed: exact idea provenance, product boundary, criterion allocation, requirements discovery, ambiguity/risk handling, architecture decisions, system design, security/privacy/operability obligations, test strategy, and progressive human questioning.

But the implementation should sit on the runtime that already exists:

```text
core immutable records + CAS + mutation plans
        +
relationship definitions + temporal carry policies
        +
existing SDLC requirement/decision/feature/test/work-item contracts
        +
P7 graph / traceability / coverage / eligible-scoped-work
        +
P8 trusted agent / clarification / successor machinery
        +
P7 decomposer / design explorer
        +
P6 planned-commit readiness
        +
P8 isolated execution
```

The most consequential changes from the first review are therefore:

- **do not build a new invalidation engine;**
- **do not build a new question schema;**
- **do not overload commit-scoped `design-brief`;**
- **do not assume repo-less Workflow agents work today;**
- **do not duplicate P7 decomposition/planned-commit synthesis;**
- **do treat relationship endpoint/carry-policy compatibility as part of every new artifact design;**
- **do use generic CAS/mutation-plan/idempotency infrastructure for Phase 09 concurrency and atomicity;**
- **do keep live-provider evidence separate from deterministic/fake-provider proof.**

With those corrections, Phase 09 can remain ambitious at the product-discovery level while becoming much smaller and safer at the infrastructure level. The 64-row candidate sequence intentionally decomposes each new semantic seam into a commit-sized unit and uses composition steps wherever the audit proves the underlying capability already exists.
