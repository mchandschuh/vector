# B0014-07 — Revalidate P9-54 and document the zero-block live aggregate

## Scope

Run the final fresh provider-free and explicitly live aggregates, verify teardown, and
revalidate P9-54 without opening P9-55 from partial evidence.

## Required sequence

1. Inspect the final diff and invalidate all affected prior evidence.
2. Run the provider-free aggregate and verify its provider-free boundary and truthful
   permitted live prerequisites.
3. Run the explicit live aggregate with authorized configuration and the separate live
   owners.
4. Verify every disposable container, database data directory, temporary Git fixture,
   telemetry directory, and evidence artifact has the required bounded lifecycle. The
   live aggregate wrapper must report `evidence_absent=true` after removing its ledger.
5. Confirm the selected live aggregate has 100% `PASS`, zero `FAILED`, zero `BLOCKED`,
   exit `0`, and no secret leakage.
6. Run the P9-54 gate and update only fresh Phase 09 evidence. Leave P9-55 unopened
   unless the existing P9-54 gate promotes.

## Validation

```bash
npm run audit:log-all --strict
npm run audit:log-all --allow-live-agents --strict
npm run audit:phase9-milestone-d-gate -- --strict
npm run check:audit-manifest
npm run check:audit-matrix-coverage
git diff --check
```

Evidence tier: fresh full CLI aggregate/operator audit with genuine live-provider
receipts, teardown/absence inspection, and P9-54 gate review.

The required explicit-live result is `failed: 0`, `blocked: 0`, exit `0`. If credentials,
provider/model availability, runtime behavior, or teardown fails, record the exact
blocker and keep P9-54 `STOP_BLOCKED`; do not reinterpret the failure as success.

## C7 implementation status

The aggregate wrapper now owns the explicit-live run ID/evidence path when invoked through
`audit:log-all`, removes the temporary ledger during EXIT/INT/TERM cleanup, and verifies
container, data, and evidence absence. The fresh provider-free and explicit-live aggregate
results were collected after the corrective runner/teardown changes:

- provider-free: `147 total; 144 passed; 0 failed; 3 blocked; exit 1`;
- explicit-live: `148 total; 144 passed; 0 failed; 4 blocked; exit 1`;
- both runs: `teardown=verified container_absent=true data_absent=true evidence_absent=true`.

The explicit-live run removed the prior two implementation failures; its four remaining
blocks are the genuine P9 live owner, P8 JavaScript live owner, P8 Python live owner, and
P8 final gate. No provider-backed receipt was produced because all authorized live
configuration variables were absent. P9-54 inventory passed but correctly did not promote.

## Planned commit

`B0014-07: Document zero-block live aggregate evidence`

## Dependencies

All previous B0014 steps, authorized live configuration, fresh P8 JavaScript/Python
receipts, fresh P9 requirement-author receipt, and the existing P9-54 promotion contract.