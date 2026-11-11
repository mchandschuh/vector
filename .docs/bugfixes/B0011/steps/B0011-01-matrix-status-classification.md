# B0011-01 — Classify matrix status from the leading declaration

## Status

Implemented and focused evidence proven. Fresh aggregate revalidation is complete in
B0011-03.

## Objective

Make `scripts/check_audit_matrix_coverage.js` read a matrix row's status from the
leading status declaration in its evidence cell, so explanatory prose cannot change
the classification.

## Required behavior

The checker must classify these forms as follows:

| Evidence prefix | Classification |
| --- | --- |
| `Implemented — ...` | implemented |
| `Partial executable ...` | partial |
| `Planned — ... implemented tier ...` | planned |
| `Blocked — ...` | planned |
| `Pending ...` | planned |
| `Artifact-only — ...` | artifact-only |
| legacy `` `P9-01`, ... `` planned form | planned |

The existing Phase 04 rows must remain explicitly Planned and must not receive
manifest owners merely to satisfy the faulty classification.

## Affected artifacts

- `/home/michael/src/personal/vector/scripts/check_audit_matrix_coverage.js`
- `/home/michael/src/personal/vector/scripts/test/audit_matrix_status_test.js`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/04/audit-matrix.md`
- B0011 and current-task evidence records

## Implementation boundary

This step changes only static matrix-status interpretation and its regression proof.
It does not change runtime code, provider registration, manifest ownership, or the
meaning of any matrix rule.

## Validation

Run the focused black-box status test, manifest validation, the four-rule-scoped Phase
04 coverage, the strict Phase 04 operator, static checks, and then the mandatory fresh
aggregate:

```bash
node scripts/test/audit_matrix_status_test.js --strict
npm run check:audit-manifest
node scripts/check_audit_matrix_coverage.js \
  --matrix .docs/workflows/sdlc/phases/04/audit-matrix.md \
  --manifest scripts/test/audit-manifest.json \
  --rule sdlc.cross-namespace.policy-rejection \
  --rule sdlc.collision.alias-candidate \
  --rule sdlc.proxy.merge-attribution \
  --rule sdlc.disclosure.leakage
node scripts/test/sdlc_phase_four_test.js --strict
npm run typecheck
npm run lint
git diff --check
npm run audit:log-all
```

Evidence tier: static regression, operator audit, and fresh provider-free aggregate.

## Planned commit sequence

1. `B0011-01: Repair audit matrix status classification` — parser and focused
   regression test.
2. `B0011-02: Record Phase 04 matrix classification evidence` — Phase 04 and active
   dossier evidence after focused checks pass.
3. `B0011-03: Revalidate Milestone A after matrix repair` — fresh aggregate result and
   truthful P9-11 promotion decision.

The final aggregate evidence is documented by B0011-03. The three expected live-provider
P8 blocks remain separately owned and do not block this provider-free Milestone A gate.