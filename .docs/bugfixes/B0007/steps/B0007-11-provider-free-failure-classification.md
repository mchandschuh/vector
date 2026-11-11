# B0007-11 — Classify provider-free live-evidence failures

## Contract

Define and validate the aggregate classification for provider-free runs that cannot
produce independently recorded live-provider evidence. The offline
`npm run audit:log-all` path must remain provider-free, must not manufacture
`P8_LIVE_JAVASCRIPT*` or `P8_LIVE_PYTHON*` evidence, and must report the resulting
Phase 08 final-gate failure as an intentional provider prerequisite rather than a
product regression.

The classification must preserve strict non-zero exit behavior until the required
operator-owned evidence exists. It must not make the final gate pass by setting
environment variables implicitly, reusing historical run IDs, or treating preflight
output as live evidence.

## Confirmed failure and evidence

The latest `/home/michael/src/personal/vector/audit.log` records:

- lines 27715–27728, `audit.phase8-final-gate`:
  - `FAIL N1`: `P8_LIVE_JAVASCRIPT_RUN_ID/P8_LIVE_JAVASCRIPT not supplied`;
  - `FAIL N2`: `P8_LIVE_PYTHON_RUN_ID/P8_LIVE_PYTHON not supplied`;
  - `NOT PROMOTED PHASE_08`;
- lines 44705–44711, aggregate result:
  `Total: 91; passed: 88; failed: 3; blocked: 0; overall exit: 1`,
  followed by `audit_exit_code=1` and verified teardown.

The final-gate implementation at
`/home/michael/src/personal/vector/scripts/test/phase8_final_gate_test.js` requires
both an independently supplied run identifier and a corresponding `passed` marker.
The current runner intentionally disables live-provider execution, so the missing
identifiers are expected in offline mode and cannot be repaired by changing the
final-gate assertion.

## Affected resources

- `/home/michael/src/personal/vector/scripts/audit_log_all.sh` provider-free runner
  boundary;
- `/home/michael/src/personal/vector/scripts/test/phase8_final_gate_test.js`, N1/N2
  evidence requirements;
- `/home/michael/src/personal/vector/scripts/test/audit-manifest.json` and aggregate
  status handling;
- `/home/michael/src/personal/vector/.docs/bugfixes/B0007/steps/B0007-07-live-evidence-policy.md`;
- B0007-08 clean-rerun classification and the latest `/home/michael/src/personal/vector/audit.log`.

## Evidence and validation

- Run the aggregate in offline mode and verify no provider request is made and no live
  evidence identifiers are emitted.
- Verify N1/N2 fail closed when either identifier or its `passed` marker is absent.
- Verify the log distinguishes provider-blocked/intentional live prerequisites from
  independent implementation failures.
- Verify a provider-free run never reports `PROMOTED PHASE_08`.
- Verify explicitly supplied live evidence inputs are not logged with secret values and
  are accepted only under the documented operator-approved live mode.
- Verify aggregate exit status remains non-zero while required live evidence is absent.

## Dependencies and non-goals

B0007-01 supplies the runner boundary; B0007-08 supplies the latest aggregate
evidence; B0007-10 must separately repair the JavaScript loader failure. This step does
not authorize a provider-backed run and does not create or reuse live evidence.

Do not weaken the Phase 08 final gate, convert blocked provider prerequisites into
passes, or classify the independent JavaScript loader defect as provider-blocked.

## Proposed commit

`B0007-11: Classify provider-free live-evidence failures`

## Status

Implemented and unit/manifest validated. Commit `305c47f` adds explicit manifest-owned
blocked classification while preserving strict non-zero behavior and independent-failure
classification. End-to-end aggregate evidence is deferred to the fresh bespoke
B0007-13 run because the current shell lacks `VDB_TEST_DATABASE` for direct report-mode
execution.