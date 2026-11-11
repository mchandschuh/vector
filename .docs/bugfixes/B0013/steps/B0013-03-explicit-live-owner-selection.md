# B0013-03 — Implement explicit mock/live requirement-author audit selection

## Scope

Implement the P9-54 audit-owner contract that is currently missing:

1. Register a provider-free requirement-author mock owner.
2. Register a separate requirement-author live owner with a separate script/entry,
   not a conditional mock script.
3. Extend the aggregate runner’s documented argument contract so the default mode runs
   provider-free owners only and the explicit `--allow-live-agents` mode runs the live
   owner in addition to the required mock owners.
4. Preserve strict exit semantics, stable `PASS`/`FAIL`/`BLOCKED` reporting, safe
   provenance, and cleanup.

The implementation may change only the aggregate runner, manifest, package entrypoint,
new focused runner/live-owner tests, and associated audit documentation. It must not
change P9-54 into a waiver or make `audit_log_all.sh` contact a provider by default.

## C3 design

Use an optional manifest `aggregateMode` field. Existing entries default to `default`;
the new P9-54 live owner is `live` and is omitted from provider-free selection. The
requirement-author mock owner is `default` and always selected. `scripts/test_all.js`
parses `--allow-live-agents`, rejects unknown aggregate flags, and selects live-marked
owners only when explicitly enabled. The shell wrapper recognizes direct and npm-forwarded
live opt-in forms and exports only a boolean selection marker to child audits.

## Required behavior

- `npm run audit:log-all --strict` is provider-free and never enables live credentials.
- `npm run audit:log-all --allow-live-agents --strict` explicitly selects the distinct
  live-owner manifest entry while retaining the mock owner.
- Unsupported/ambiguous argument forms fail closed with a safe diagnostic and non-zero
  status; npm does not silently discard the mode flag.
- The live owner requires explicit provider/model/profile configuration and records only
  redacted provenance. Missing or stale configuration remains `BLOCKED`/`NOT PROVEN`.
- The live requirement-author cannot finalize, approve, answer reserved human questions,
  mutate protected state, or dispatch work.
- The two owner IDs, scripts, supported modes, matrix mappings, and non-goals are
  distinct and machine-checkable.

## Validation contract

Focused mode/manifest checks must prove default no-provider behavior, explicit live-owner
selection, rejection of unknown/ambiguous options, no secret leakage, distinct owner IDs,
and preserved cleanup/exit status. Then run:

```bash
npm run check:audit-manifest
npm run check:audit-matrix-coverage
node scripts/test/<focused-live-selection-test>.js --strict
git diff --check
```

The exact focused test filename is `scripts/test/audit_runner_mode_test.js`. No live
provider run may be reported as passed from a synthetic or provider-free test.

## C3 evidence status

The two distinct owners, runner selection, and focused regression are proven at the
selection/contract tier on 2026-09-24. Default and explicit-live selection checks,
manifest/matrix/protocol checks, syntax, shell parsing, and diff review passed. The live
owner remains blocked at the functional evidence tier because no authorized provider
configuration/session receipt is available; C4 owns aggregate/live revalidation.

## Planned commit

`B0013-03: Add explicit requirement-author live audit selection`

## Dependencies

B0013-01 and B0013-02 must be proven before final aggregate validation. This step may
be implemented independently of the final live provider credentials, but it cannot claim
live functional evidence without them.
