# B0011 — Correct audit-matrix status classification
## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Repair the Phase 04 audit-matrix coverage failure that incorrectly classifies two
explicitly Planned rows as implemented when their explanatory evidence mentions the
implemented tier. Restore truthful matrix/manifest ownership validation without adding
audit owners or changing Phase 04 runtime behavior.

## Observed defect

The mandatory fresh aggregate on 2026-09-23 failed in
`audit.sdlc-phase-four`, step M2. The coverage checker reported:

```text
implemented matrix rule 'sdlc.cross-namespace.policy-rejection' has no executable audit owner.
implemented matrix rule 'sdlc.disclosure.leakage' has no executable audit owner.
```

Both rows are intentionally Planned and have no manifest owner. Their evidence cells
begin with `Planned —`, but also contain the phrase `implemented tier`. The checker used
`/\bimplemented\b/i` against the entire evidence cell, so explanatory prose overrode
the explicit row status.

## Root cause and owner

Root cause: `scripts/check_audit_matrix_coverage.js` inferred status from any matching
status word in the complete evidence cell rather than the leading status declaration.

Earliest owner: Phase 04 P4-11 audit-matrix/coverage maintenance. This is a static
audit-contract defect, not a missing provider or runtime defect.

## Scope boundary

In scope:

- status parsing in `scripts/check_audit_matrix_coverage.js`;
- focused black-box regression coverage for supported matrix status declarations;
- Phase 04 evidence and P9-11 aggregate revalidation.

Out of scope:

- adding owners for the two Planned rows;
- changes under `src/core/` or `modules/sdlc/`;
- changes to Phase 04 runtime behavior or provider logic;
- repairing the unrelated expected provider-free P8 blocked classifications;
- opening P9-12 before the fresh aggregate passes.

## Required outcome

The checker must classify status from the explicit leading declaration. In particular,
`Planned — ... implemented tier ...` must remain Planned. Existing implemented,
partial, pending/blocked, artifact-only, and legacy planned forms must retain their
existing classifications.

## Validation contract

Focused evidence:

```bash
node scripts/test/audit_matrix_status_test.js --strict
npm run check:audit-manifest
npm run check:audit-matrix-coverage
node scripts/test/sdlc_phase_four_test.js --strict
```

Closing evidence after the focused repair:

```bash
npm run typecheck
npm run lint
git diff --check
npm run audit:log-all
```

The aggregate must complete with teardown verification and no material Phase 04
failure before P9-11 may be promoted.

## Status

The parser repair, isolated status regression, manifest validation, strict Phase 04
operator proof, and mandatory fresh aggregate are complete. The fresh aggregate
reported 103 total, 100 passed, 0 failed, and 3 expected live-provider blocks, with
verified teardown. The Phase 04 blocker is resolved and Milestone A is promoted.
P9-12 remains planned and unopened in this scoped delivery.