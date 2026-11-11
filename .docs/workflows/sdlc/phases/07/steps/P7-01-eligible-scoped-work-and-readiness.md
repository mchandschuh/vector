# Step P7-01 — Eligible scoped work and readiness contract

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P7-01`. Upstream contract mapping: U1.
Prerequisite: Phase 06 gate proven.

## Required reading

1. [`../README.md`](../README.md), [`../todo.md`](../todo.md), and
   [`../../06/README.md`](../../06/README.md)
2. [`../../06/readiness-and-chunking.md`](../../06/readiness-and-chunking.md)
3. [`../../06/domain-model.md`](../../06/domain-model.md) and
   [`../../06/contracts.md`](../../06/contracts.md)
4. [`../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md`](../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md)
   §§ current-contract reconciliation and future delivery implications
5. Phase 02 exact-record, snapshot, test-planning, and evidence contracts

## Objective

Implement the bounded upstream eligibility capability that Phase 07 consumes: an exact
scoped work item is eligible only when its requirements/scope are ready, its applicable
architecture is ready, and its test strategy is linked and current. The evaluator must
return a versioned, explainable result and must fail closed for raw product intent,
missing gates, stale inputs, unverifiable inputs, or unauthorized readiness claims.

## Numbered delivery steps

1. **Design:** Define the exact scoped-work input, requirements-ready,
   architecture-ready, and test-strategy-linked gate records, owner/scope binding,
   evaluator and policy versions, freshness/invalidation rules, result states, ordered
   reasons, and the receipt needed by downstream planned-commit/readiness consumers.
   Separate an immutable historical evaluation from permission to dispatch a changed
   input set.
2. **Implementation:** Add the eligibility/readiness provider and durable projections
   through the existing generic public façades. Preserve exact version references and
   upstream provenance; expose a fail-closed capability check and do not create a
   Phase 07 shortcut around the deterministic evaluator.
3. **Tests/audit:** Prove each readiness gate independently, a fully eligible scoped
   item, raw-intent rejection, missing/stale/incompatible input rejection, owner and
   scope isolation, changed-input invalidation, deterministic reason ordering, and
   read-after-rejection non-persistence with a strict fresh-process PostgreSQL fixture.
4. **Commit:** Commit the eligibility contract, provider, fixture, and focused audit
   evidence together.
   **Proposed commit message:** `P7-01: Implement eligible scoped-work readiness`

## Explicit non-goals

Do not implement broad product-idea intake, interaction-profile lifecycle, graph answers,
criterion/test traceability, coverage sufficiency, human inbox behavior, or Phase 07
review/role/execution behavior in this step.

## Implementation notes

The installed U1 capability is provided by `sdlc.eligible-scoped-work`. Its exact
work-item extension carries an ordered `gates` list and exact policy reference; the
selected `execution-policy-profile` declares the matching gate logical types and the
`childQuestions.requireAllAnswered` rule. The provider resolves incoming generic
`clarifies` edges, reads exact clarification-request children, and blocks any open
question when that policy rule is enabled. It remains read-only and does not grant
execution, acceptance, coverage, or human authority.

Focused unit, module-manifest, generic exact-child-reader, typecheck, module-catalog,
definition-artifact, bootstrap, and strict Docker PostgreSQL evidence passes. The
original sourced `.env` endpoint was unavailable, so validation used the documented
unique Docker fixture without modifying the shared `vector-postgres` container.

## Definition of done

`P7-01` is `proven` when its reconciled owner ledger, installed eligibility capability,

## Completion evidence

Proven on 2026-09-16: `npm run prepare:test-db` and
`npm run audit:phase7-eligible-scoped-work -- --strict` passed against the unique
Docker PostgreSQL fixture, including all U1 invariants and teardown/absence proof.
registered strict audit, and fresh passing fixture establish the U1 contract without
claiming that readiness is execution or acceptance proof.
