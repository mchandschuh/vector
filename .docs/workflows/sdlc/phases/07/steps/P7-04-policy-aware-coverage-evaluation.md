# Step P7-04 — Policy-aware criterion and invariant coverage evaluation

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P7-04`. Upstream contract mapping: U4.
Prerequisites: `P7-01` and `P7-02` proven.

## Required reading

1. [`../README.md`](../README.md), [`../todo.md`](../todo.md), and
   [`../audit-matrix.md`](../audit-matrix.md)
2. Phase 02 test-plan, snapshot, result, evidence, applicability, and review contracts
3. [`../../06/domain-model.md`](../../06/domain-model.md),
   [`../../06/readiness-and-chunking.md`](../../06/readiness-and-chunking.md), and
   [`../../06/contracts.md`](../../06/contracts.md)
4. [`../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md`](../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md)
   §§ criterion/invariant coverage and future delivery implications

## Objective

Implement the authoritative policy-aware evaluator that determines whether exact
requirement, criterion, and invariant mappings have applicable, current, sufficient,
non-conflicting evidence for a declared review or completion decision. It must explicitly
reject stale, insufficient, conflicting, unmapped, unverifiable, or manual-required
coverage and retain policy/evaluator provenance for every result.

## Numbered delivery steps

1. **Design:** Define coverage input and output schemas, policy and evaluator versioning,
   applicability and required-test rules, stale/conflict/insufficient/manual-required
   states, waiver and expiry semantics, evidence freshness, deterministic aggregation,
   and the exact review/readiness consumers allowed to rely on a result.
2. **Implementation:** Add the authoritative coverage evaluator and read-only result
   provider using U2 exact mappings and captured Phase 02 observations. Persist
   immutable evaluation receipts with input digests, policy provenance, ordered reasons,
   and required re-evaluation actions; never promote coverage from a generic passing
   command or inferred commentary.
3. **Tests/audit:** Prove complete positive coverage, unmapped and stale mappings,
   insufficient or conflicting results, manual/compliance-required obligations,
   expired/invalid waivers, changed-input re-evaluation, deterministic aggregation,
   review/acceptance non-acceptance on negative states, and read-after-rejection
   non-persistence with a strict fresh-process fixture.
4. **Commit:** Commit the evaluator contract, provider, fixture, and focused audit
   evidence together.
   **Proposed commit message:** `P7-04: Add policy-aware coverage evaluation`

## Explicit non-goals

Do not implement independent review state, human approval, focused inference roles,
execution, model quality scoring, or a substitute for captured Phase 02 evidence.

## Definition of done

`P7-04` is `proven` when its U4 owner ledger, installed policy-aware evaluator,
registered strict audit, and fresh negative-state fixture establish authoritative coverage
results without allowing an evaluator result to manufacture evidence.

## Completion evidence

Proven on 2026-09-16: focused U4 tests/typecheck and
`npm run audit:phase7-coverage -- --strict` passed complete, stale, conflicting,
unmapped, unverifiable, insufficient, manual-required, provenance, and teardown checks.
