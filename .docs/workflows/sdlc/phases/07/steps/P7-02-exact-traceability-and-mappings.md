# Step P7-02 — Exact criterion, invariant, and test traceability

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P7-02`. Upstream contract mapping: U2.
Prerequisite: `P7-01` proven.

## Required reading

1. [`../README.md`](../README.md), [`../todo.md`](../todo.md), and
   [`../../06/domain-model.md`](../../06/domain-model.md)
2. Phase 02 requirements, test-case/test-step, snapshot, result, evidence, and review
   contracts
3. [`../../06/contracts.md`](../../06/contracts.md) and
   [`../../06/readiness-and-chunking.md`](../../06/readiness-and-chunking.md)
4. [`../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md`](../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md)
   §§ current-contract reconciliation and future delivery implications

## Objective

Implement authoritative exact traceability for every acceptance-relevant requirement,
product-scoped acceptance criterion, and invariant. The contract must map in both
directions through planned test cases and steps, validation checkpoints, observed
results/snapshots, applicable evidence, and review/completion decisions without treating a
related or passing test as sufficient evidence.

## Numbered delivery steps

1. **Design:** Define stable criterion/invariant identities, allocation and successor
   rules, canonical exact-reference shape, mapping cardinality, applicability and
   omission states, version/freshness semantics, and forward/reverse traversal. Define
   how a mapping is invalidated when a requirement, criterion, invariant, test,
   checkpoint, result, evidence, or review changes.
2. **Implementation:** Add the traceability registry/provider and exact mapping
   operations through generic public façades. Enforce immutable identity and
   product-scoped criterion allocation at the upstream owner; preserve supplied
   identifiers in downstream Phase 07 proposals and packages. Return deterministic
   unresolved, stale, conflicting, and unmapped states rather than inferring links.
3. **Tests/audit:** Prove exact forward and reverse traversal, identifier uniqueness and
   successor behavior, requirement/criterion/invariant-to-test-step mapping,
   checkpoint/result/snapshot/evidence/review linkage, stale and unmapped rejection,
   conflicting mapping rejection, unauthorized allocation rejection, and
   read-after-rejection non-persistence with a strict fresh-process fixture.
4. **Commit:** Commit the traceability contract, provider, fixture, and focused audit
   evidence together.
   **Proposed commit message:** `P7-02: Add exact traceability mappings`

## Explicit non-goals

Do not decide whether mapped evidence is sufficient, answer a human question, select an
execution policy, review/accept work, or allow Phase 07 roles to allocate or renumber
criterion identities.

## Definition of done

`P7-02` is `proven` when the U2 owner ledger, installed exact-mapping capability,
registered strict audit, and fresh authority/provenance fixture all pass.

The dedicated Docker PostgreSQL fixture passed after the audit harness explicitly
created its generated namespace through the generic namespace façade and used the
force-scoped namespace teardown path.

## Completion evidence

Proven on 2026-09-16: `npm run audit:phase7-exact-traceability -- --strict` passed
against the unique Docker PostgreSQL fixture, including exact bidirectional tuples,
freshness, rejection readback, and teardown/absence.
