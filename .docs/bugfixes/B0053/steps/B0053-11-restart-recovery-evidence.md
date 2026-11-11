# B0053-11 — Prove restart and end-to-end recovery

## Objective

Prove the complete durable lifecycle: caller termination does not stop work, server restart
resumes work, worker restart recovers leases, and a second authoritative server is rejected.

## Design

- Use a fresh disposable PostgreSQL fixture for operator evidence.
- Use bounded bulk data before any larger Janus qualification.
- Read back queue state, record embedding state/identity/dimensions, attempt state, and worker
  registration state independently.
- Keep live-provider failures visible as failures.

## Implement

- Add strict operator audit scripts and final evidence documentation.
- Record exact image/source/runtime identities and teardown/absence checks.

## Test

- Bulk submit then terminate the caller.
- Restart the server during queued and active work.
- Restart the worker during a leased attempt.
- Start a second server on another port and verify singleton rejection.
- Validate durable completion, retry, failure, and no-duplicate outcomes.

## Review

- Final requirements, architecture, security, persistence, and scope review.
- Do not close while required live/provider/operator evidence is missing.

## Commit

`B0053-C13: Prove Vector service restart and worker recovery`

## Completion record

- **Status:** fully evidenced at the C13 operator tier; root implementation-complete status is retained
  because separate C04/C08 evidence gates remain open.
- **Fresh evidence passed:** explicit fresh PostgreSQL preparation; compiled server liveness/readiness;
  caller SIGTERM after durable submit; server restart with operation/database readback; second-server
  singleton rejection; server SIGTERM; teardown/absence.
- **Exact receipt:** image `vector-runtime:b0053-c12`, manifest
  `sha256:2e9b317e1c8acf5862430cffaf053631f8876a38927058bc2b6adb3b076b9c3`; source branch `master`;
  compiled server `dist/server/main.js`.
- **Worker/provider receipt:** `b0053-recovery12-1791092902-563329` passed exact profile/requirement/
  queue admission, SIGKILL interruption, expired-lease generation replacement, real OpenRouter
  completion, terminal provider failure, no duplicate/requeue, registration lifecycle, and absence.
- **Live provider receipt:** `b0053-final-provider-1791092669-555179` recorded a current-run
  `providerBacked: true` OpenRouter receipt with verified teardown.
- **Remaining root gates:** C04 connection-loss/full-suite and C08 embedding-supervisor
  restart/concurrency evidence remain open; do not promote root B0053 until those pass.
- **Evidence commit:** `3c220fd7` (`B0053-C13: Document worker and provider recovery evidence`).