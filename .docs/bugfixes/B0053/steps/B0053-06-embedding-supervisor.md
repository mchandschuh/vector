# B0053-06 — Start the embedding supervisor

## Objective

Process durable embedding queue rows independently of the caller and preserve progress across
server restarts.

## Design

- Reuse `EmbeddingWorker` claim, lease, retry, and terminal-state behavior.
- Start one supervisor from the managed server runtime, not from an HTTP request.
- Stop new claims during graceful shutdown and leave durable recovery to existing lease rules.
- Make cadence, concurrency, and enablement explicit configuration.

## Implement

- Add a server-owned embedding supervisor and lifecycle hooks.
- Expose queue depth and worker state through health/status.
- Do not change embedding identity or queue semantics without a separate contract.

## Test

- Caller returns while embedding remains pending.
- Supervisor drains a fixture queue.
- Provider retry/failure remains durable.
- Server restart resumes work.
- Concurrent workers do not double-complete a row.

## Review

- Confirm slow provider calls do not block HTTP request handling.
- Confirm only the service lifecycle starts the supervisor.

## Commit

`B0053-C08: Run durable embedding work from the Vector service`