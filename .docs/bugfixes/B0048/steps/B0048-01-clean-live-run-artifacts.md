# B0048-01 — Clean live run artifacts

The aggregate run ID uniquely owns all `/tmp/${RUN_ID}-*` event, conversation, and metadata
files. Wrapper cleanup must remove that exact prefix and fail when any matching artifact
remains. Container-prefixed evidence and data paths retain their existing checks.

## Focused evidence

- `bash -n scripts/audit_log_all.sh`: pass.
- `node scripts/audit_runner_mode_test.js --strict`: all six steps pass, including T0.
- `node scripts/live_audit_runner_test.js`: pass.
- C2 aggregate `audit-log-all-1790875788-109498` passed 178/178 and reported complete
  container/data/evidence/artifact absence; direct checks confirmed the unique prefix absent.