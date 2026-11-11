# B0007-08 — Rerun and close the complete bespoke audit

## Contract

After B0007-01 through B0007-07, run the complete strict audit through the new
`npm run audit:log-all` entrypoint against a fresh bespoke Docker PostgreSQL fixture.
Record the exact image/container/port/data directory, preparation result, audit exit status,
log path, per-audit summary, live-provider mode, and teardown/absence checks.

Every remaining failure must be classified as a confirmed independent defect, an explicitly
blocked provider prerequisite, or an intentional/deferred audit scope. No aggregate pass may
be claimed from a partial run or from a log file whose wrapper exit status is unknown.

## Affected artifacts

- `/home/michael/src/personal/vector/audit.log` evidence output;
- B0007 README and all step statuses;
- current-task dossier if the bugfix is active there;
- no unrelated source or shared database state.

## Evidence

- `npm run audit:log-all` exit status is preserved;
- all manifest audits are summarized with pass/fail/blocked status;
- complete audit output is present in `audit.log`;
- `git diff --check`, audit-manifest and matrix checks pass;
- container, data directory, status artifacts, temporary module source, and generated
  database state are absent after teardown;
- B0007 README changes to `IMPLEMENTATION_COMPLETED` only when all required outcomes are
  proven or explicitly owner-blocked, and to `COMPLETED_EVIDENCE_DOCUMENTED` only after
  every blocking/required outcome is proven.

## Dependencies

All earlier B0007 steps. A live-provider result is not required for the offline runner’s
provider-blocking classification, but it is required only where the Phase 08 promotion gate
explicitly requests fresh live evidence.

## Proposed commit

`B0007-08: Record clean aggregate audit evidence`

## Status

Superseded by B0007-13. The fresh closure run executed all 91 audits with 88 passed,
0 failed, and 3 explicitly blocked provider/live prerequisites; exit `1` and verified
teardown were preserved. B0007 is implementation-complete but does not claim full
evidence closure or Phase 08 promotion without separately authorized live evidence.