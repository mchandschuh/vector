# B0030-01 — Record the embedding lifecycle defect and design contract

## Objective

Create the durable reproduction and design contract before source edits. Establish the
relationship between record state, queue state, provider outcomes, embedding identity, and
operator repair scope.

## Reproduction

On the Janus runtime at `/data/personal/janus/vector/checkout`, before the operational repair:

```text
record_versions: 110
vectors: 0
completed: 0
failed: 43
pending: 67
embedding_queue.pending: 43
embedding_queue.failed: 0
```

The failed records were user records. The 67 pending records were system records excluded by
the normal P5-D1 queue eligibility rule.

The current source path is:

```text
/home/michael/src/personal/vector/src/core/storage/RecordService.ts
```

The `embedCommittedRecord()` catch path changes `record_versions.embedding_state` to `failed`
without changing the queue row. This creates a pending-queue/failed-record mismatch.

## Design decisions to settle before implementation

- Decide whether the durable queue is the sole source of truth for provider work.
- Prefer queue-first writes with one shared state machine for inline and worker execution.
- Define retryable versus terminal provider failures.
- Define whether a failed record remains pending until retry exhaustion.
- Define current-only, all-version, normal-eligibility, and explicit-all-record scopes.
- Preserve sanitized provider errors without preserving secrets or authorization headers.
- Define how completed vectors are invalidated when embedding identity changes.

## Acceptance criteria

- The exact pre-fix state mismatch is recorded in the current-task dossier before source
  implementation.
- The lifecycle state table names every valid and invalid record/queue combination.
- The system/internal eligibility decision is explicit and does not silently broaden normal
  writes.
- Implementation steps and planned commits are recorded in `todo.md` before implementation.

## Planned commit

`B0030-C1: Record embedding lifecycle and operator repair defects`

## Status

`proven` for intake/reproduction and design-contract documentation. Source implementation remains
`planned`; C2–C6 are the required implementation and completion-evidence steps.