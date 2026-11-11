# B0059-04 — Prove configured/all namespace recovery and teardown

## Objective

Run the complete B0059 multi-namespace gate and repair only defects introduced by namespace
scope, activation, bootstrap, or worker-claim changes.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/.cline-iterate/prompt.md`
- All preceding B0059 step files and completion records.
- B0058 completion record if available.
- B0053 worker/recovery evidence and B0056 prerequisite status.

## Design

Use a newly started disposable PostgreSQL fixture with explicit database arguments. Create at
least two namespaces and exact records in each. Exercise configured and all modes separately,
then exercise worker claim concurrency/recovery and teardown.

## Implement

- Repair only B0059 regressions found by the gate.
- Update evidence/status records with exact run IDs, commands, and limitations.
- Do not implement habits or unrelated B0056 residual audit owners.

## Test

- Full affected unit/module suite.
- Fresh configured-mode discovery and claim evidence.
- Fresh all-mode discovery and claim evidence.
- Historical bootstrap from sequence zero and independent cursor replay.
- Multiple concurrent leases on different exact targets.
- Worker restart/lease expiry/scope-fencing recovery.
- Namespace creation/deletion/empty namespace behavior.
- Teardown/absence of activations, cursors, registrations, projections, queue rows, attempts,
  leases, and generated records.
- Typecheck, lint, build, diff, and applicable strict audits.

## Review

- Every scope/bootstrap criterion has evidence at the correct tier.
- No accidental global serialization or cross-namespace leakage.
- No habits runtime work is hidden in the gate.
- Residual blockers have named owners and next actions.

## Commit

`B0059-C05: Prove AgentWork namespace scope and recovery`

## Completion record

Record exact commands/results, database/image identifiers without secrets, evidence tiers,
teardown proof, residual blockers, and commit hash.
