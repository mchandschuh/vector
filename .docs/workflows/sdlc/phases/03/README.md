# Phase 03 — Temporal Correctness

**Status:** Implemented and operator-proven; retained as the Phase 03 contract and
evidence record.
**Parent:** [SDLC implementation plan](../../plan.md) §8 · [research roadmap](../../sdlc_deep_research.md) §18.3  
**Predecessor:** [Phase 02 — Traceability and Evidence](../02/README.md)  
**Owner:** [Phase 03 implementation todo](./todo.md)

## Purpose

Phase 03 makes Vector's relationship and version history temporally correct. It adds
generic, executable carry-forward semantics; valid-time and recorded-time history;
append-managed assertion lifecycle; historical reads; and rebuildable current
projections. It turns Phase 02's exact, append-only evidence assertions into a
complete historical model without weakening their scope or rewriting prior facts.

An implementation is not allowed to make a temporal feature partially available. A
write path either enters the one core transition boundary and emits a plan/receipt, or
it fails as unsupported until it does. In particular, a successful `RecordService`
version update, mutation-plan operation, direct relationship write, assertion write,
and JSONL import must not produce different carry or history semantics merely because
they entered the core through different façades.

## Current-source reconciliation

The five carry-policy values already exist as **declarative definition data** in
`src/core/relationships/relationshipDefinition.ts`, and the installed SDLC definition
artifacts already declare individual values. The current `RecordService.update` route
does not interpret those values as temporal lifecycle behavior. This package therefore
specifies a target state, not a claim that a declared policy is executable today. Before
implementation, reconcile every proposed façade with the actual public core seams and
preserve the current Phase 02 append-only assertion storage until the canonical migration
and dual-read checks prove the replacement path.

The current implementation has four relevant facts that constrain the design: (1)
`RecordService.updateInTransaction` changes the current record pointer and emits
`revisionOf`; (2) `PostgresMutationPlanOperationExecutor` composes record, direct, and
assertion creates in one core transaction; (3) `RelationshipAssertionService` currently
creates append-only `active` assertions; and (4) Phase 02 JSONL is format version 2 and
has migration inventory through `022_mutation_plan_idempotency.sql`. Phase 03 must
extend—not retrospectively mislabel—those contracts. The proposed `023`–`027` numbers
are placeholders, and the Phase 03 JSONL format/version is not available until its
parser, export order, import validation, and compatibility policy ship together.

The central invariant is: **a new record version never copies an incident
relationship implicitly.** Core evaluates the governing declarative policy and either
leaves the prior segment historical, closes it, creates an explicit successor, creates
a pending successor, or schedules a recomputation. Evidence, execution, review, and
snapshot bindings use `never` and therefore cannot acquire a successor by versioning.

## Non-negotiable ownership boundary

| Core platform owns | Module owns |
| --- | --- |
| Carry-policy enum and execution; transition planning/application; temporal segment and correction persistence; valid/recorded interval algebra; generic record/assertion/direct-edge adapters; atomic locking/rollback; historical query filtering; generic diff; projection watermark/rebuild/verify; generic lifecycle commands and errors | Relationship-definition data: `carryPolicy`, declarative field dependency selectors, and optional generic transition constraints; domain-specific authorization/evidence/gate validation through read-only validators; domain-specific audit wording and views; schema/catalog promotion of its policy artifacts |

A module never receives a write repository, transaction, or callback that can execute a
transition. It may inspect the core-built proposed plan through the existing read-only
domain-validation view and return violations. Core applies the deterministic outcome,
including `never`; no `sdlc` branch, predicate switch, or module-ID special case is
permitted under `src/core/`.

## In scope

1. Generic executable policies: `always`, `untilInvalidated`, `revalidate`,
   `recompute`, and `never`.
2. Generic bitemporal records, relationship segments, assertions, corrections, and
   lifecycle-event provenance.
3. Atomic record-version transition planning, application, rollback, and concurrent
   writer behavior.
4. Historical reads at `--valid-at` and optionally `--recorded-at`; relationship
   differences and forensic canonical reads.
5. Generic current projections, explicit watermarks/lag, rebuild, and verification.
6. Incremental migration of Phase 1 direct relationships and Phase 2 assertions to
   one canonical temporal relationship model, while preserving compatibility reads.
7. SDLC declarative policy mapping, especially a hard `never` policy for evidence,
   execution, review, and snapshot scope.

## Explicitly deferred

- Phase 04: cross-namespace mutation/authorization, workspace snapshots, releases,
  deployment federation, and distributed clock reconciliation.
- Phase 05: semantic/hybrid retrieval, embedding-derived views, and ranking.
- Automatic causal inference, automatic approval, or treating a carry successor as
  proof without the domain's existing exact-evidence policy.
- General event sourcing for every record field. Phase 03 uses append-managed temporal
  rows and lifecycle events only where needed for reproducible history.

## Artifact map

| Document | Purpose |
| --- | --- |
| [decisions.md](./decisions.md) | Decisions that require project-log adoption before implementation |
| [interfaces.md](./interfaces.md) | Generic core lifecycle, query, projection, and module-extension contracts |
| [domain-model.md](./domain-model.md) | Temporal entities, interval rules, carry policies, and SDLC policy declarations |
| [persistence.md](./persistence.md) | Canonical/projection stores, retention, query/index, and compatibility model |
| [migrations.md](./migrations.md) | Additive/replay-safe physical migration, backfill, dual-read, and rollback procedure |
| [data-flows.md](./data-flows.md) | Atomic transitions, correction, projection, recovery, and validation ordering |
| [commands.md](./commands.md) | Proposed generic CLI grammar and module-overlay boundary |
| [examples.md](./examples.md) | Canonical temporal transition and historical-query envelopes |
| [validation.md](./validation.md) | Generic invariants, module validation seam, and rejection behavior |
| [audit-matrix.md](./audit-matrix.md) | Stable core/module audit-rule ownership and evidence requirements |
| [test-plan.md](./test-plan.md) | Unit, PostgreSQL integration, gold fixture, and strict operator proof plan |
| [todo.md](./todo.md) | Authoritative ordered implementation and phase-gate ledger |

## Enrichment and consistency record

This package was refined against the checked-in core contracts, Phase 02 documentation,
the Phase 03 roadmap, the audit coverage script, and the Phase 06 file-by-file review
method. The resulting rules are deliberately repeated at their owning boundaries:

| Concern | Normative location | Cross-document consequence |
| --- | --- | --- |
| Immutable historical policy | [decisions](./decisions.md), [interfaces](./interfaces.md), [persistence](./persistence.md) | Historical replay uses the captured definition record/policy snapshot, never a newly resolved active definition. |
| One transition boundary | [interfaces](./interfaces.md), [data flows](./data-flows.md), [todo](./todo.md) | Every present and future version-producing route delegates or rejects; private `*InTransaction` seams remain core-only. |
| Exact Phase 02 evidence | [domain model](./domain-model.md), [validation](./validation.md), [examples](./examples.md) | A temporal successor is not proof and cannot replace an exact assertion, snapshot, run, review, or evidence reference. |
| Planned audit coverage | [audit matrix](./audit-matrix.md), [test plan](./test-plan.md), [todo](./todo.md) | Matrix tooling must recognize Phase 03 planned rows before any row is called implemented. |

## Reading and implementation order

Read this overview, then the [decisions](./decisions.md), [interfaces](./interfaces.md),
and [domain model](./domain-model.md) before treating any persistence, command, or
example snippet as implementable. Next reconcile the persistence/migration and flow
contracts against the actual Phase 02 seams; then implement validation, commands, and
module declarations; finally use the audit, test, and todo documents as the completion
ledger. Examples are deliberately target-state envelopes and never substitute for CLI
help, installed definition inspection, or runtime evidence.

## Phase gate

The phase is complete only when a temporal gold fixture proves all of the following:

1. each of the five policies gets identical core execution for a synthetic non-SDLC
   module and for an SDLC policy declaration;
2. version evolution cannot carry `never` evidence, execution, review, or snapshot
   bindings, including through a generic core write path;
3. a valid-time query and a valid-plus-recorded-time query distinguish engineering
   history from later corrected belief without future leakage;
4. source and target can evolve concurrently without rewriting historical endpoints;
5. an unknown valid-time legacy row is never claimed to match a `--valid-at` cut and is
   returned only as explicitly indeterminate context when requested;
6. a stale projection reports a core-ordered watermark and a forensic canonical query
   remains correct; and
7. rebuilding the generic current projection from canonical temporal history verifies
   identically at the selected watermark, with fixture teardown proven;
8. a definition change proves old segments retain their captured policy snapshot/digest
   while new work captures the new policy; and
9. every version-producing route either emits the same core transition receipt or
   fails closed without writing an ungoverned successor.