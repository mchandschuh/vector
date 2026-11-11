# B0021 — Repair the 48 failing aggregate audits

## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Investigate and repair every audit reported failed by the 2026-09-25 full aggregate
run. Each failed audit owns two numbered commits in manifest order:

1. an investigation commit that reproduces the failure, records the root cause, and
   adds/updates focused diagnostic evidence;
2. a repair commit that implements the minimal fix derived from that investigation,
   validates the audit, and updates the current-task evidence.

The independently blocked `audit.phase8-final-gate` live-evidence owner is not included
as a failed-audit repair item.

## Baseline

Command: `npm run audit:log-all --strict`

Result: 155 total, 106 passed, 48 failed, 1 blocked, exit 1. The runner completed all
audits without hanging. Fixture teardown passed.

## Completion evidence

Command: `bash scripts/audit_log_all.sh --strict`

Fresh fixture: `vector-audit-log-all-1790536144-112383`, PostgreSQL image
`vector-postgres:pg17-age-1.6.0-pgvector-0.8.2`, host port `30383`.

Result: 155 selected audits, 154 passed, 0 failed, 1 blocked, exit 1. The sole blocked
row is the excluded `audit.phase8-final-gate` live-evidence owner. Teardown verified
`container_absent=true data_absent=true evidence_absent=true`.

The B0021 failed-audit objective is therefore proven at the fresh aggregate tier. The
live-provider evidence block remains outside B0021 and is not represented as a failure.

Live completion evidence: `bash scripts/audit_log_all.sh --allow-live-agents --strict`
completed on the fresh fixture `vector-audit-log-all-1790537187-148224` with 158 total,
158 passed, 0 failed, 0 blocked, and exit 0. Both independent live owners recorded
provider-backed current-run receipts, `audit.phase8-final-gate` reported `PROMOTED PHASE_08`,
and teardown verified `container_absent=true data_absent=true evidence_absent=true`.

## Boundaries

- Preserve the explicit CLI PostgreSQL configuration contract from B0020.
- Use a fresh disposable PostgreSQL fixture for every database-backed reproduction.
- Do not treat a shared root cause as permission to omit an audit's investigation and
  repair pair; each item must record its own evidence and validation.
- Do not repair the live-provider block in `audit.phase8-final-gate` without the required
  independently approved live evidence.

## Status

B0021 implementation and required completion evidence are complete. The repair program
was delivered through the numbered investigation/repair commits and category batches
recorded in Git history, followed by the fresh aggregate above. The final B0021-50
repair corrected a false P9-55 N1 harness-mutation assertion; it did not change product
mutation behavior.

The independent `audit.phase8-final-gate` owner remains outside B0021's repair boundary,
but its required live evidence is now proven in the clean aggregate above.
