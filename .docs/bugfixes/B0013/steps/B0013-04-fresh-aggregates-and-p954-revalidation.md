# B0013-04 — Rerun aggregates and revalidate Milestone D promotion

## Scope

Perform the final evidence-only recovery after B0013-01 through B0013-03. Do not repair
runtime behavior in the P9-54 gate or open P9-55 from a partial result.

## C4 design/status

C1–C3 are committed and proven at their declared tiers. C4 is now proven at the
aggregate/evidence-classification tier and owns fresh aggregate execution, teardown/absence inspection,
P9-54 evidence classification, and the bounded manifest correction required to classify
the live owner's expected unavailable-configuration result as `BLOCKED` rather than
`FAILED`. It must preserve the separate mock/live owner selection and stop on any missing
or failed required evidence.

## Required sequence

1. Inspect the final staged/unstaged diff and invalidate evidence affected by the last
   corrective change.
2. Run a fresh provider-free aggregate with the unique disposable fixture.
3. Confirm only the explicitly permitted P8 live prerequisite rows remain blocked, if
   applicable; every other failure/blocker is non-exempt.
4. Run a fresh explicit live aggregate with the separate requirement-author owner,
   only when live configuration and authorization are present. Otherwise record
   `STOP_BLOCKED`; do not simulate the provider.
5. Verify container/data teardown and absence after both runs.
6. Run the P9-54 inventory/promotion owner and update the Phase 09 matrix, ledger, and
   current-task review only from fresh evidence.
7. Open P9-55 only if the final review disposition is `CONTINUE` and all required
   provider-free and live evidence is proven.

## Validation contract

```bash
npm run audit:log-all --strict
npm run audit:log-all --allow-live-agents --strict
npm run audit:phase9-milestone-d-gate -- --strict
git diff --check
```

The aggregate logs must contain safe mode/owner summaries, preserved exit codes, and
verified teardown. A provider-free pass cannot satisfy the live requirement-author
criterion. Any failed or missing required result keeps P9-54 `STOP_BLOCKED` and leaves
P9-55 unopened.

## C4 final evidence

- Fresh provider-free aggregate: `147 total; 144 passed; 0 failed; 3 blocked; exit 1`;
  only the permitted P8 JavaScript/Python/final-gate live prerequisite rows were blocked;
  teardown verified container/data absence.
- Fresh explicit-live aggregate: `148 total; 144 passed; 0 failed; 4 blocked; exit 1`;
  live mode selected both distinct P9-54 owners, and the unavailable live owner was
  classified `BLOCKED` by `P9_REQUIREMENT_AUTHOR_LIVE_CONFIGURATION_REQUIRED`; teardown
  verified container/data absence.
- P9-54 strict inventory owner passed all inventory invariants but did not self-promote.
- C4 is proven for fresh aggregate classification and teardown. P9-54 promotion is
  `STOP_BLOCKED` because no authorized live provider/model/API configuration and real
  bounded session evidence exists. P9-55 remains unopened.

## C4 first-run finding

The first fresh live aggregate selected the distinct live owner but classified its
expected `NOT PROVEN P9_54_LIVE_REQUIREMENT_AUTHOR` output as `FAILED` because the
manifest had no `aggregateFailureClassification`. The minimal correction is manifest
metadata only; no provider, runtime authority, or promotion rule is weakened. Both
fresh aggregates are invalidated and must be rerun after this correction.

## Planned commit

`B0013-04: Revalidate Milestone D after aggregate recovery`

## Dependencies

All prior B0013 steps and their fresh evidence are prerequisites. This is the only step
allowed to change the P9-54 disposition, and only when the gate contract is proven.
