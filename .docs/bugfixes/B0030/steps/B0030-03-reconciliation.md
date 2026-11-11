# B0030-03 — Reconcile missing, stale, failed, and contradictory embeddings

## Objective

Add a reusable deterministic reconciliation service that identifies embedding-integrity
problems and repairs queue eligibility without requiring operators to import Vector internals.

## Required work

Classify each record version into bounded categories:

```text
complete
missing-vector
missing-identity
stale-identity
failed-with-queue
failed-without-queue
pending-without-queue
queue-record-mismatch
excluded-by-policy
empty-record
```

Use the canonical embedding text builder and `EmbeddingIdentity` comparison rather than
duplicating ad hoc hash or metadata rules.

Support namespace scope, current-only scope, all-version scope, default eligibility scope,
explicit all-record scope, dry-run reporting, transactional requeue, stale-lease reset,
duplicate-safe queue insertion, and idempotent repeated invocation.

Existing vectors must be retained in prior-vector fields when a replacement is queued, in
accordance with the existing embedding migration policy.

## Acceptance criteria

- Every candidate category is deterministic and included in structured output.
- A failed eligible record with no queue row receives exactly one queue row.
- A pending queue row with contradictory record state is normalized safely.
- A completed record with missing or stale identity is requeued.
- Dry-run performs no mutation.
- Re-running reconciliation produces no duplicate queue rows and no unintended state changes.
- Excluded system/internal records are reported rather than silently omitted.

## Planned commit

`B0030-C3: Reconcile missing and failed embeddings`

## Status

`proven` in C3. Unit classification/command tests passed 6/6. Fresh PostgreSQL owner
`b0030-c3-reconcile3-1790798959-3520851` passed 2/2 with dry-run immutability, all declared
categories, default/all-record policy, current/all-version scope, stale-lease reset,
prior-vector retention, queue identity normalization, duplicate-safe idempotency, and
container/data teardown absence.