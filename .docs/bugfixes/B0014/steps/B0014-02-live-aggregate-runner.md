# B0014-02 — Propagate explicit live execution through the aggregate runner

## Scope

Extend the aggregate runner and shell wrapper so explicit live mode supplies each live
owner's declared execution flags and safe evidence path, while default mode remains
provider-free and never receives live credentials or durable-fixture markers.

## Required behavior

- `npm run audit:log-all --strict` remains provider-free.
- `npm run audit:log-all --allow-live-agents --strict` selects the live owner family and
  passes `--run-live`, `--run-durable`, or other owner-specific flags only where declared.
- `P8_PHASE8_DURABLE_FIXTURE=1` is scoped to the explicit P8 live owners.
- Unknown and ambiguous options fail closed.
- The runner creates a unique current-run evidence location without printing secrets.
- Child exit status, owner status, aggregate classification, and teardown remain truthful.

## Affected artifacts

- `scripts/test_all.js`;
- `scripts/audit_log_all.sh`;
- `scripts/test/audit-manifest.json`;
- focused aggregate runner tests and audit documentation.

## Validation

```bash
node scripts/live_audit_runner_test.js
node scripts/audit_runner_mode_test.js --strict
npm run check:audit-manifest
npm run check:audit-matrix-coverage
node --check scripts/test_all.js
bash -n scripts/audit_log_all.sh
git diff --check
```

Evidence tier: focused CLI/contract and static review. The runner contract test proves
default mode receives no live flags/markers, explicit mode receives only manifest-declared
flags/markers plus a unique current-run evidence path, and unsafe manifest metadata is
rejected. On 2026-09-24, the runner contract, aggregate mode, manifest, matrix, Node,
shell, and diff checks passed. A focused selection pass does not prove a live provider
session.

## C2 evidence status

Implemented and proven at the focused CLI/contract/static tier. The explicit aggregate
now provides a unique `LIVE_AUDIT_RUN_ID` and `LIVE_AUDIT_EVIDENCE_FILE` to selected live
owners, while default mode provides neither and remains provider-free. No provider was
contacted and no live functional evidence is claimed.

## Planned commit

`B0014-02: Propagate live execution settings through aggregate runner`

## Dependencies

B0014-01 must define the owner metadata and evidence handoff before this runner change.