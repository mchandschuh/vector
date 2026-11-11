# B0014-05 — Validate current-run Phase 08 live evidence

## Scope

Make the Phase 08 final gate consume only validated JavaScript and Python live receipts
from the current explicit aggregate run.

## Required behavior

- Missing, stale, mismatched, synthetic, provider-free, secret-bearing, or un-torn-down
  receipts fail closed.
- JavaScript and Python evidence remain independently owned and independently correlated.
- The gate does not rely on child-process environment mutation or historical variables.
- The existing no-manufactured-marker and no-prototype-promotion controls remain active.
- Only two current successful language receipts can satisfy the live evidence requirement.

## Affected artifacts

- `scripts/test/phase8_final_gate_test.js`;
- evidence ledger/receipt validator;
- aggregate runner handoff and Phase 08 manifest classification;
- focused unit/contract tests.

## Validation

```bash
npm test -- tests/unit/scripts/aggregate-audit-classification.test.ts
node scripts/test/phase8_final_gate_test.js --strict
npm run check:audit-manifest
git diff --check
```

The final gate direct run is expected to remain non-passing until fresh authorized
receipts exist; that limitation must be recorded rather than bypassed. A temporary
contract-only ledger was used to prove positive file handoff and owner-set validation,
but it is not live-provider evidence.

## C5 implementation status

The final gate now validates the current aggregate ledger instead of relying on child
processes mutating parent environment variables or historical `P8_LIVE_*` markers. It
requires exactly the JavaScript and Python live owners and preserves the existing
fail-closed no-ledger output. Unit/contract, negative-gate, manifest, syntax, and diff
checks passed on 2026-09-24 at the unit/contract/static tier; genuine live receipts
remain unavailable.

Evidence tier: unit/contract plus strict gate review, followed by aggregate integration
evidence in B0014-07.

## Planned commit

`B0014-05: Validate current-run Phase 08 live evidence`

## Dependencies

B0014-01 through B0014-04; the P8 owners must emit the agreed receipt shape.