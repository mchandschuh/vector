# B0053-09 — Add the restartable agent worker

## Objective

Add a long-running worker process that executes bounded attempts while remaining replaceable and
non-authoritative.

## Design

- Register and renew a worker identity.
- Poll or receive compatible claims.
- Create an ephemeral Cline/model session per attempt.
- Renew leases while active and submit only structured bounded results.
- Terminate/suspend attempts durably when human input is required.

## Implement

- Add the worker loop entrypoint and lifecycle controller.
- Compose existing `PullWorker`, manifest, `ClineAdapter`, and runner-control services.
- Keep provider credentials in worker configuration only.

## Test

- Fake-SDK attempt lifecycle.
- Provider/session failure and cleanup.
- Worker crash and lease recovery.
- Restart with a new registration generation.
- No duplicate materialization.

## Review

- Confirm the process does not own graph, queue, readiness, or materialization authority.
- Confirm model sessions are attempt-scoped rather than indefinitely persistent.

## Commit

`B0053-C11: Add the restartable Vector agent worker process`

## Completion record

- **Status:** implementation completed; fresh OS/process restart and real queue/provider recovery
  evidence remain B0053-C13.
- **Implementation:** added the HTTP-only `WorkerControlClient`, `AgentWorkerProcess`, default
  `@cline/sdk` runtime factory, configurable deployment factory, registration renewal, bounded
  Cline attempt lifecycle, failure cleanup, replacement generation, and `vector-agent-worker` bin.
- **Validation:** focused worker-process tests (2), strict fake-SDK `audit:agent-worker-process`,
  typecheck, lint, build, and diff checks passed.
- **Limitation:** no fake audit is used to claim a fresh OS worker restart, live provider, real queue
  claim, or lease recovery; those require C12 packaging and C13 operator evidence.