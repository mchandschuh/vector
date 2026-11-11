# Step P7-12 — Audit matrix and Phase 07 final gate

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P7-12`. Workflow mapping: final gate.
Prerequisites: `P7-01` through `P7-11` and `P7-13` proven.

## Required reading

1. `../README.md#phase-gate` and `../todo.md`
2. All Phase 07 dossiers, Phase 06 final evidence, and affected Phase 02 evidence
3. `../../../../workflow/workflow_module_detailed_design.md` §§57–59
4. `../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md`
   (upstream boundary, Hello World illustrative path, and criterion-coverage traceability direction)

## Objective

Promote only runtime-proven Phase 07 audit rules and close only after every readying,
review, and observability invariant has fresh evidence.

## Numbered delivery steps

1. **Design:** Re-read every row and gate criterion. Reopen stale/unproven work and
   route a discovered gap to its owning row rather than hiding it in this final gate.
   Verify that broader product-discovery work remains explicitly deferred and that each
   Phase 07 step consumes only the exact U1–U4 inputs proven by its owning contract.
2. **Implementation:** None; this is an evidence-only gate.
3. **Tests/audit:** Run all Phase 07/06/affected Phase 02/core/module tests, strict
   fixtures, including the P7-13 Hello World pipeline simulation with command/requirement
   capture, policy-selected language question, human answer, readiness invalidation and
   re-evaluation, terminal-output validation, result upload/ingestion, and completion,
   manifest/matrix checks, static checks, boundary scan, and final document review after
   the last relevant change.
   Require the U4 coverage-evaluation and `sdlc.phase7.criterion-coverage-traceability`
   proofs, and retain any broader deferred policy as deferred rather than fabricating
   coverage evidence.
4. **Commit:** Commit the evidence-only Phase 07 closure after final status/diff review.
   **Proposed commit message:** `docs(phase7): record P7-12 evidence`

## Explicit non-goals

Do not begin deferred Workflow W8/broad W9/W10 or fleet/concurrency work in this gate.

## Definition of done

`P7-12` is `proven` only when every Phase 07 blocking/required row and gate criterion
has fresh named evidence.

## Completion evidence

Implemented-unproven after fresh evidence on 2026-09-17: an isolated Docker PostgreSQL
fixture passed `npm run prepare:test-db`, all 11 P7 row-specific strict audits, typecheck,
lint, manifest, matrix, module-catalog, and core-schema-extract checks. The aggregate
`npm run test:all -- --summary-json` passed all 69 audits with 0 failures and 0 blocked
audits. The dedicated container and bind-mounted data directory were removed and absence
was verified. P7-12 remains implemented-unproven because the matrix rule
`sdlc.phase7.criterion-coverage-traceability` has no dedicated executable owner proving
the complete bidirectional criterion-to-review contract.