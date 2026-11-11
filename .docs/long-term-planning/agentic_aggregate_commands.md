# Agentic aggregate SDLC commands

## Purpose

This document records the design review for schema-driven aggregate SDLC commands
intended for operational use and agentic software development. It is a planning
record, not a claim that every command described here is implemented.

## Suitability summary

The proposed aggregate surface is directionally suitable, provided aggregate commands
compile one closed input document into one deterministic `MutationPlan` and use
`MutationPlanService` as the transaction boundary.

The proposed commands are:

```text
sdlc repository bootstrap
sdlc feature create
sdlc feature review
```

Recommended additions are:

```text
sdlc feature create-batch
sdlc feature finalize
sdlc aggregate validate
sdlc aggregate plan
sdlc feature context
sdlc feature readiness
sdlc plan explain
sdlc reference resolve
```

One aggregate command is atomic. A command-file array remains sequential and is not
atomic across entries.

## Operational suitability

The existing `sdlc release-deployment ingest` command is the strongest aggregate
precedent. Aggregate commands should preserve its important properties:

- closed Draft 2020-12 input validation;
- deterministic operation aliases and ordering;
- one declarative mutation plan;
- dry-run without record, relationship, allocator, or idempotency persistence;
- idempotency replay and conflict detection;
- module-specific error reasons over generic mutation-plan errors;
- no module-owned transaction or SQL access.

The existing planning convenience commands are not a sufficient aggregate precedent:
they create independent records, do not create relationships, and accept unconstrained
payload objects.

### Repository bootstrap boundary

`repository bootstrap` should register repository identity and optionally a draft product
boundary. It must not imply repository initialization, cloning, branch observation, code
snapshot capture, application identity, or Workflow authority.

The repository record owns canonical URL and object format. Branch observations,
commit projections, and snapshots remain separate facts. Alias collisions must direct
the operator to explicit alias detection/reconciliation rather than silently merging.

An atomic repository-plus-product bootstrap requires a newly created repository exact
reference inside the product payload. Current mutation plans only resolve aliases in
relationship endpoints; the generic blocker is symbolic references inside record payloads.

### Feature creation boundary

`feature create` creates draft/proposed records only. It may create a feature, nested
requirements, requirement-owned criteria/invariants, draft test cases, and an optional
proposal design artifact, but it must not create implementation evidence, execution runs,
execution results, approval, or acceptance.

The command requires an exact `logicalType: "product"` reference. A feature is a product
capability/slice, never a product boundary. New aggregate input must not use
`feature.payload.productBoundary` as a product substitute. The existing optional feature
`productBoundary` schema field remains for legacy compatibility, but the aggregate policy
must reject new feature-level product-boundary ownership and direct callers to `product`.

Feature membership uses the installed structural predicate:

```text
product --contains--> feature
feature --contains--> requirement
```

`decomposes` remains available for explicit obligation decomposition, but is not emitted
by ordinary feature aggregate creation. The command must not emit both predicates merely
to represent membership.

Acceptance criteria remain nested in requirements and use the product-scoped allocator.
Invariants remain requirement-owned nested values. There is no first-class invariant
record in the current vocabulary. Exact traceability identifies an invariant using the
owning requirement exact reference plus `invariantId`.

### Feature review boundary

`feature review` appends an immutable review observation. It does not activate, finalize,
approve, or otherwise mutate the reviewed feature lifecycle. Human authority is required
for an approved disposition, consistent with the existing review command.

The review scope must support planning artifacts, at minimum `feature`, `design-spec`,
and `planned-commit`; `product`, `requirement`, `test-case`, and `work-item` are useful
additional scopes. A planning review may have exact scope references without a code
snapshot. Code-oriented reviewed snapshots remain supported and distinct.

Finalization is a separate explicit CAS successor operation requiring an exact current
feature and an accepted review/authority decision.

## Agentic software-development suitability

The existing graph, clarification, proposal, readiness, test-planning, traceability,
and human-inbox surfaces provide good bounded primitives. Aggregate commands should be
agent-safe by separating:

```text
bounded context read
  -> proposal/aggregate validation
  -> deterministic dry-run plan
  -> clarification or correction
  -> draft persistence
  -> independent review
  -> human/policy finalization
  -> implementation planning
  -> external execution and evidence ingestion
```

Aggregate validation errors must identify JSON Pointer paths, stable codes, retryability,
affected exact references, and a controlled next action. Agents should be able to repair
one nested item without regenerating unrelated aggregate content.

Recommended convenience operations are projections or validators, not new durable record
types. Do not add an `aggregate`, `agent`, or `agent-session` record solely for this
workflow. Do not add a first-class criterion or invariant record while the existing
nested ownership and exact traceability contracts remain sufficient.

## Generic mutation-plan blocker

The core mutation-plan extension must support symbolic record references in arbitrary
record payload values, including nested arrays and objects. The implementation should:

1. preallocate exact record-version identities for every `create-record` operation;
2. register every create alias before executing any operation;
3. recursively substitute symbolic aliases anywhere in record input payloads;
4. permit forward references and cycles among record payloads;
5. preserve existing relationship/assertion alias resolution;
6. reject unknown aliases and malformed symbolic-reference objects before writes;
7. keep physical IDs out of dry-run claims when they are not actually allocated;
8. preserve idempotency fingerprints over the semantic plan, not generated random IDs.

The preallocation is core-owned. Domain modules continue to submit declarative plans and
do not receive transaction or storage internals.

## Aggregate result/error contract

Aggregate mutations should return a stable envelope containing:

- `status`: `planned`, `created`, `unchanged`, `conflict`, `invalid`, or `blocked`;
- `persisted` and `dryRun` booleans;
- `replayed` where applicable;
- plan fingerprint and operation count;
- exact created/reused refs;
- child results and warnings;
- mutation receipt when persisted.

Aggregate errors should include:

- stable aggregate code;
- safe message;
- `retryable`;
- `nextAction`;
- issue list with JSON Pointer `path`, stable issue code, expected/actual values where
  safe, and affected exact refs.

Recommended next actions include `fix-input`, `refresh-exact-ref`, `retry-same-key`,
`use-new-idempotency-key`, `request-human-review`, `answer-clarification`,
`create-missing-artifact`, `split-aggregate`, and `inspect-aliases`.

## Vocabulary changes

The current vocabulary is broadly adequate. The following clarifications/extensions are
required:

- document that invariants are requirement-owned nested objects, not records;
- document feature identity, lifecycle, product containment, and review semantics more
  explicitly;
- preserve the legacy optional feature `productBoundary` schema field but disallow its
  use as product identity in new aggregate commands;
- document `contains` as feature-to-requirement membership for aggregate creation;
- extend `reviewOf` endpoint policy to planning scopes;
- distinguish product-scoped and feature-scoped design-spec subjects, or explicitly state
  that design specs are product-scoped with feature scope nested in `designScope`;
- defer broad planned-commit relationship expansion until exact payload references and
  readiness semantics are reconciled.

## Staged delivery

The implementation is tracked as B0050 with the following ordered commits:

1. Record this analysis and the bugfix/task contracts.
2. Extend core mutation plans with preallocated symbolic payload references.
3. Add the reusable SDLC aggregate error/result contract.
4. Reconcile feature boundary policy, `contains` membership, and planning review scope.
5. Run integrated validation and deliver any separately scoped corrective repair.

## Explicit non-goals

- no automatic approval or readiness authority;
- no execution or deployment orchestration;
- no command-file transaction boundary change;
- no module-private DDL;
- no new aggregate/agent/session/invariant/criterion record unless a later reviewed
  vocabulary decision proves the current nested/projection model insufficient;
- no silent historical feature-to-product reclassification.
