# B0030-05 — Add the supported embedding recomputation workflow

## Objective

Provide one supported operator command that detects, requeues, processes, and verifies
embeddings without custom JavaScript or imports from Vector source modules.

## Proposed command

```text
vector embeddings recompute --namespace janus --all-record-versions --json
```

Suggested options:

```text
--namespace <name>
--all-records
--all-record-versions
--dry-run
--max-records <n>
--once
--json
```

## Required behavior

The command must:

1. Resolve the configured provider without printing credentials.
2. Detect missing, stale, failed, and contradictory embedding states.
3. Report candidate counts in dry-run mode without mutation.
4. Requeue candidates transactionally and idempotently.
5. Process candidates with bounded retries and concurrency-safe leases.
6. Require an actual provider vector before reporting completion.
7. Return non-zero when required candidates remain incomplete.
8. Report completed, retryable, failed, excluded, unchanged, and remaining counts.
9. Support namespace and explicit current/all-version scope.
10. Make system/internal inclusion explicit through `--all-records` or equivalent policy.

Expected result shape:

```json
{
  "namespace": "janus",
  "candidates": 110,
  "requeued": 110,
  "processed": 110,
  "completed": 110,
  "retryQueued": 0,
  "failed": 0,
  "excluded": 0,
  "remaining": 0
}
```

## Acceptance criteria

- A seeded database can be repaired using only the compiled CLI.
- A provider-free fake-provider integration test proves state transitions and result counts.
- A live provider smoke test is optional and only runs with explicit credentials.
- Credentials and raw provider authorization data never appear in command output or durable
  result artifacts.
- The command distinguishes successful recomputation from mere queue insertion.

## Planned commit

`B0030-C5: Add supported embedding recomputation workflow`

## Status

`proven` in C5. Added `vector embeddings recompute` over the existing reconciliation and
worker authorities. The command supports repeatable namespace scope, explicit
`--all-records`/`--all-record-versions`, dry-run, bounded processing, structured counts, and
result-aware non-zero exit when required candidates remain incomplete. Worker claims are fenced
to the reconciled candidate IDs so unrelated queue work is not drained.

Focused unit/worker/CLI validation passed 24/24. Fresh fake-provider PostgreSQL owner
`b0030-c5-recompute4-1790799596-3541343` passed 2/2, proving dry-run immutability, real vector
completion, identity metadata, prior-vector retention, explicit scope, retryable failure,
secret-free durable error, incomplete-work exit, and teardown absence. Fresh compiled operator
audit owner `b0030-c5-audit-1790799730-3545326` passed H1/B1/B2 and teardown absence; its
retained process invocations redact the database password. `recompute` does not claim a live
provider smoke test; deterministic fake-provider persistence is the required owner.