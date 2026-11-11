# B0053-08 — Expose the fenced worker protocol

## Objective

Expose the narrow registration, claim, lease, manifest, and result operations required by an
independently restartable agent worker.

## Design

- Reuse existing worker registration, generation, profile, capability, attempt, and lease DTOs.
- Require worker identity and active lease scope on every mutating operation.
- Keep server-bound validation/materialization authoritative.

## Implement

- Add worker API adapters around `WorkflowRunnerControlService` and related facades.
- Return bounded manifests and safe receipts.
- Do not expose raw repositories, storage, arbitrary commands, or database credentials.

## Test

- Registration, renewal, expiry, and replacement.
- Claim/heartbeat/complete/fail/release fencing.
- Stale registration and lease rejection.
- Result-schema and manifest-scope validation.

## Review

- Security-review worker impersonation and secret disclosure risks.
- Confirm ordinary clients cannot invoke worker authority.

## Commit

`B0053-C10: Expose the fenced Vector worker control protocol`

## Completion record

- **Status:** protocol implementation and registration-security evidence completed; full queued
  attempt/manifest execution and independent worker-process evidence remain B0053-C11/C13.
- **Implementation:** composed existing generic Workflow worker/profile/attempt/lease/context/manifest
  services and exposed bounded server-owned worker DTO routes. No raw storage, repositories, commands,
  credentials, or claim token are included in the public manifest.
- **Validation:** 20 focused transport/control assertions, typecheck, lint, build, and diff checks
  passed. Strict `audit:worker-control` passed fresh PostgreSQL profile admission, registration,
  renewal, replacement, conflict rejection, secret metadata rejection, and teardown/absence.
- **Limitation:** the audit does not claim a real queued attempt claim, provider execution, or worker
  process restart; those require the completed execution requirement fixture and later steps.