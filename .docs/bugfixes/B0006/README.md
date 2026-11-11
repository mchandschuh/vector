# B0006 — Exact P8-19 aggregate audit evidence

## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Make the durable P8-19 audit report exact aggregate evidence. A successful leaf-step sequence
must not be reported as complete when an aggregate fixture-graph prerequisite failed, and a
fixture-graph failure must explain the actual versus expected persisted records.

## Defect

The fresh B0005 verbose audit passed the Python clarification, successor, implementation, review,
and teardown paths, but the inner durable fixture reported `FAIL C2-H1` without diagnostic values.
Its assertion counted all namespace records and compared that count with the six seeded
non-clarification records, although profile declarations can legitimately add framework-owned
records. The Python owner checked selected C2/C3 leaf steps rather than aggregate C2/C3 proof,
so the outer result could pass while inner `P8_C2_DURABLE_PREQUESTION_GRAPH` and
`P8_C3_CLARIFICATION_WAIT` remained `NOT PROVEN`.

## Boundaries

- Verify exact expected seeded logical IDs and logical types, not an incidental namespace total.
- Emit only bounded safe IDs/counts/types/model labels; never emit record payloads, credentials,
  prompts, or authorization material.
- Require aggregate C2 and C3 proof in the Python owner.
- Distinguish bootstrap/default provider settings from profile-selected models in audit output.
- Do not alter production Workflow/SDLC behavior or weaken any audit invariant.

## Numbered steps

1. [Repair exact C2-H1 fixture evidence](steps/B0006-01-exact-fixture-evidence.md)
2. [Require aggregate owner proof and label model sources](steps/B0006-02-aggregate-owner-gate.md)
3. [Run fresh strict P8-19 audit and close evidence](steps/B0006-03-fresh-audit-and-close.md)

## Status

Proven on 2026-09-19. The final fresh strict disposable audit passed exact C2-H1, aggregate
C2/C3, C4/C5, authority negatives, verbose diagnostics, API-key absence, and teardown.
Evidence: `/tmp/b0006-p819-final-1789844972.log`.