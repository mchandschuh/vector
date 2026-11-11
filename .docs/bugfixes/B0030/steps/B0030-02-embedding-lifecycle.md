# B0030-02 — Keep embedding record and queue state consistent

## Objective

Repair record and queue state transitions so provider success, retry, terminal failure, lease
loss, and transaction failure cannot leave contradictory durable state.

## Required work

- Align `RecordService` writes with the durable queue/worker state machine by removing the
  provider call from the post-commit write path while preserving its constructor contract.
- Ensure provider failures do not update a record to terminal `failed` while its queue row is
  still `pending`.
- Ensure retryable failures preserve a retryable record state and sanitized queue error.
- Ensure terminal failures update record and queue state consistently in one transaction.
- Ensure successful vector and identity writes occur atomically with queue completion.
- Preserve lease ownership and concurrent-worker protections.
- Queue-first processing is authoritative; the former inline provider path is removed rather than
  retained as a second outcome writer.

## State invariants

Valid states must include:

```text
pending record + pending/in_progress queue
completed record + completed queue + non-null vector and identity
failed record + failed queue after terminal retry exhaustion
```

The implementation must reject or repair these invalid combinations:

```text
failed record + pending queue
completed record + null vector
completed queue + null vector
failed record + missing queue when the record is eligible
```

## Acceptance criteria

- Focused tests fail on the old state mismatch and pass after repair.
- Provider errors are sanitized before persistence.
- A transaction rollback leaves both record and queue state unchanged.
- Successful completion writes vector, identity fields, state, and queue outcome together.
- Lease loss cannot cause an unrelated worker to be marked completed or failed.

## Planned commit

`B0030-C2: Keep embedding record and queue state consistent`

## Status

`proven` after C2: focused RecordService/EmbeddingWorker/EmbeddingIdentity tests passed 54/54,
typecheck and diff checks passed, and fresh PostgreSQL owner `b0030-c2-queue-1790797868-3491960`
passed all four queue lifecycle/concurrency tests with container/data teardown absence verified.