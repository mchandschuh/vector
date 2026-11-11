# B0053-05 — Add durable asynchronous operations

## Objective

Allow long-running administrative commands to return immediately with a durable operation
identity instead of holding an HTTP request open.

## Design

- Submit with `202 Accepted`, operation ID, status URL, and idempotency key.
- Persist queued/running/completed/failed/cancelled state and bounded safe result/error data.
- Keep embedding and Workflow queues authoritative for their domain work; do not hide them in
  an untyped generic queue.

## Implement

- Add the generic operation contract and persistence only if the core capability is proven
  necessary.
- Add submission/status API handlers and a server-owned dispatcher seam.

## Test

- Idempotent duplicate submissions.
- Status polling through completion/failure.
- Restart while queued and while running.
- Sanitized provider/command failure state.

## Review

- Confirm no in-memory promise is the source of truth.
- Confirm HTTP clients are not required to remain connected.

## Commit

`B0053-C07: Add durable asynchronous Vector operations`

## Completion record

- **Status:** implementation completed; fresh server-process restart evidence remains a later C13 gate.
- **Implementation:** added the generic core-owned `vector_operations` migration, transaction-backed
  idempotent repository, bounded `DurableOperationService`, lease-based dispatcher, cancellation,
  `POST /v1/operations`, and `GET`/`DELETE /v1/operations/:id` handlers.
- **Validation:** 41 focused Vitest assertions across C07 and affected C06/C05 boundaries; typecheck,
  lint, build, migration inventory checks, and `git diff --check` passed. The strict
  `audit:durable-operations` run passed against a fresh explicitly prepared PostgreSQL database,
  including submit, replay, conflict, claim/completion, stale-lease recovery, failure, cancellation,
  and teardown/absence proof.
- **Limitation:** the audit explicitly does not prove a fresh vector-server process restart while an
  operation is queued/running; that evidence is owned by B0053-11/C13.
- **Commit:** recorded in the B0053 README after the scoped commit is created.