# B0030 — Repair embedding lifecycle integrity and provide supported recomputation

## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Ensure Vector maintains a durable, internally consistent embedding lifecycle and provides a
supported CLI path for detecting, re-enqueuing, and recomputing missing or stale embeddings.

Operators must not need to write ad hoc JavaScript or import Vector-specific source modules to
repair embedding state in PostgreSQL.

## Observed defect

The embedding implementation has several related defects.

### 1. Failed inline embeddings leave contradictory durable state

`RecordService.create()` and `RecordService.update()` create a record as `pending`, enqueue
eligible records, and then call the post-commit `embedCommittedRecord()` path.

The current failure handler updates:

```text
record_versions.embedding_state = failed
```

but does not update the corresponding `embedding_queue` row. This permits:

```text
record_versions.embedding_state = failed
embedding_queue.status = pending
```

The application therefore has no single consistent lifecycle state and no supported repair
path for this mismatch.

Relevant implementation:

```text
/home/michael/src/personal/vector/src/core/storage/RecordService.ts
```

The failure occurs in the `embedCommittedRecord()` catch path, where the provider error is
discarded and only `record_versions.embedding_state` is changed.

### 2. Existing requeue logic does not repair all failure states

The existing embedding requeue implementation is:

```text
/home/michael/src/personal/vector/src/core/embeddings/EmbeddingRequeue.ts
```

It selects current, active `user` and `imported` records. Its documented non-goals exclude
terminal failed rows as a separate requeue action. It therefore does not comprehensively repair:

- terminal `embedding_queue.status = failed` rows;
- records whose vector is null while state is `completed`;
- records whose embedding identity metadata is missing or stale;
- records with `embedding_state = failed` but no queue row;
- records with pending queue rows and contradictory record state;
- non-current versions when an operator explicitly needs historical repair;
- system records when an explicit all-record repair is required.

### 3. The supported embedding CLI is not available in the compiled runtime

The repository contains these command modules:

```text
/home/michael/src/personal/vector/src/commands/embeddings-process.command.ts
/home/michael/src/personal/vector/src/commands/embeddings-requeue.command.ts
/home/michael/src/personal/vector/src/commands/embeddings-status.command.ts
```

However, command discovery currently searches only for files ending in `.command.ts`:

```text
/home/michael/src/personal/vector/src/cli/main.ts
```

The compiled runtime contains `.command.js` files. Consequently, the compiled CLI does not
discover the embedding commands even though their source modules exist.

### 4. Manual data repair requires importing Vector internals

The Janus repair required a temporary JavaScript program that imported Vector's provider,
embedding-text builder, identity hash helper, and PostgreSQL configuration. That is an
operational design failure. Database lifecycle repair must be exposed through a supported CLI
command and must not require operators to understand Vector's internal TypeScript module layout.

## Reproduction evidence

### Environment

- Runtime checkout: `/data/personal/janus/vector/checkout`
- Runtime commit observed during repair: `7004cd2f582d526956c7e0fbf490ce848d6081d0`
- Database: `janus_vector`
- Namespace: `janus`
- PostgreSQL endpoint: `127.0.0.1:55432`
- Embedding provider: OpenRouter
- Embedding model: `openai/text-embedding-3-small`
- Vector dimensions: `1536`

### Initial database state

Before the operational repair:

```text
record_versions: 110
record_versions with vectors: 0
record_versions completed: 0
record_versions failed: 43
record_versions pending: 67
embedding_queue pending: 43
embedding_queue failed: 0
embedding_queue completed: 0
```

The 43 failed records were user records. The 67 pending records were system records excluded
from the normal embedding queue policy.

### Provider verification

After local configuration was corrected, a non-mutating live smoke test succeeded:

```text
provider: openrouter
model returned by provider: text-embedding-3-small
dimensions: 1536
finite vector: true
non-zero vector: true
```

### Operational repair evidence

The Janus namespace was repaired with a temporary provider-backed script before this bugfix
was seeded. It embedded all 110 record versions and wrote the complete embedding identity
fields.

Final state:

```text
record_versions: 110
vectors present: 110
embedding_state = completed: 110
complete embedding identity: 110
embedding_dimensions = 1536: 110
embedding_provider = openrouter: 110
embedding_model = text-embedding-3-small: 110
embedding_queue.status = completed: 43
```

The repair proves that the configured provider and persistence schema can complete the work,
but the temporary script is also direct evidence of the unsupported operator workflow this
bugfix must eliminate.

## Root-cause classification

| Boundary | Finding |
| --- | --- |
| Provider/configuration | An unavailable or unauthorized provider caused the original embedding failures; provider access was later corrected and verified. |
| Application lifecycle | Inline provider failure updates `record_versions` but not `embedding_queue`. |
| Persistence | Queue and record state can disagree. |
| Reconciliation | No supported detector repairs missing, stale, failed, or contradictory embeddings comprehensively. |
| CLI/runtime | Compiled command discovery ignores `.command.js` files. |
| Operator workflow | No supported one-command recomputation path; manual source imports were required. |
| Policy | Existing P5-D1 eligibility excludes system/internal records, while an explicit all-record repair may be required. |

## Required behavior

### Embedding lifecycle authority

For every embedding-eligible record:

1. The record and its queue row are created atomically.
2. The record remains `pending` while work is pending or retryable.
3. A provider failure cannot produce `record_versions.embedding_state = failed` while the
   queue row remains pending.
4. Retryable failures keep the record pending and retain a sanitized error in queue state.
5. Terminal failures set both `record_versions.embedding_state = failed` and
   `embedding_queue.status = failed`.
6. Successful completion updates the vector, identity metadata, record state, and queue state
   atomically.
7. No durable state combination represents an unqueued failed record or a pending queue row
   paired with a terminally failed record.

### Missing and stale embedding detection

The application must detect at least:

- `embedding_state != completed`;
- `embedding IS NULL`;
- missing `embedding_text_hash`;
- missing provider, model, or dimension metadata;
- provider, model, or dimension mismatch with active configuration;
- embedding-text hash mismatch;
- vector dimension mismatch;
- completed queue row without a durable vector;
- failed record without a requeueable queue row;
- pending queue row with contradictory record state.

Detection must be deterministic and must use the same canonical embedding-text builder and
identity comparison used by normal writes.

### Requeue behavior

Requeue must be idempotent, transactional, namespace-scoped, dry-run capable, safe for
repeated invocation, explicit about current-only versus all-version scope, explicit about
record-kind eligibility, capable of repairing terminal failed rows and missing queue rows,
capable of resetting stale queue leases and retry metadata, free of duplicate queue rows, and
observable through a structured result.

Existing vectors should be retained in prior-vector fields when the current identity is being
replaced, consistent with the existing embedding migration policy.

### CLI behavior

The compiled CLI must expose supported commands equivalent to:

```text
vector embeddings status
vector embeddings reconcile
vector embeddings requeue
vector embeddings process
vector embeddings recompute
```

At minimum:

```text
vector embeddings recompute --namespace janus --all-record-versions --json
```

must resolve the configured provider, detect missing/stale/failed embeddings, support dry-run
candidate reporting, requeue candidates transactionally, process with bounded retries, return
non-zero if required records remain incomplete, report completed/retryable/failed/excluded/
unchanged counts, and never print API keys or provider authorization headers.

## Scope

- Repair record and queue state transitions in `RecordService` and `EmbeddingWorker`.
- Add a reusable embedding-integrity and reconciliation service.
- Extend requeue behavior to repair failed and missing queue states.
- Add a supported recomputation command.
- Fix compiled command discovery for `.command.js`.
- Add focused unit, integration, compiled-CLI, and persistence tests.
- Document the operator workflow and failure classifications.
- Preserve provider, model, dimension, and embedding-text identity metadata.

## Explicit non-goals

- Do not silently change the embedding provider or model.
- Do not bypass provider authentication failures.
- Do not delete existing record versions.
- Do not fabricate vectors or mark records completed without a provider result.
- Do not weaken queue lease, retry, or concurrency protections.
- Do not expose API keys, authorization headers, or raw provider responses in durable logs.
- Do not make system/internal embedding eligibility implicit.
- Do not require operators to import Vector source modules for ordinary repairs.
- Do not change vector dimensionality without a separate migration design.
- Do not silently embed records that policy explicitly marks non-embeddable.

## Eligibility policy decision

The current P5-D1 policy queues only `user` and `imported` records. The Janus repair
demonstrated that all 110 material record versions can be embedded, including 67 system
records.

Recommended policy:

- Normal writes continue to use an explicit eligibility policy.
- All material records are repairable through an explicit `--all-records` option.
- Default reconciliation preserves the existing eligibility policy.
- `system` and `internal` records are reported as excluded unless `--all-records` is supplied.
- Empty records remain excluded and are reported separately.
- The command never silently claims that all records were repaired when policy excluded records.

## Acceptance criteria

1. A provider failure cannot leave `record_versions.embedding_state = failed` with
   `embedding_queue.status = pending`.
2. Retryable provider failures remain queued and retryable.
3. Terminal provider failures have matching terminal state in both tables.
4. Reconciliation detects missing vectors and stale embedding identities.
5. Reconciliation repairs failed rows with missing queue entries.
6. Reconciliation repairs pending queue rows whose record state is contradictory.
7. Reconciliation is idempotent and transactionally safe.
8. `vector embeddings status`, `requeue`, and `process` are available from the compiled runtime.
9. `vector embeddings recompute --dry-run` reports candidates without mutation.
10. A real recomputation command repairs a seeded database without custom JavaScript.
11. The command supports namespace and explicit all-record/all-version scope.
12. Every successfully embedded record has a non-null vector, completed state, text hash,
    provider, model, dimensions, and `embedded_at`.
13. Failed recomputation leaves records and queue rows in a consistent retryable or terminal state.
14. Fresh-process compiled CLI tests prove command discovery after build.
15. Provider errors are sanitized and do not expose credentials.
16. A fresh PostgreSQL integration test proves persistence and queue reconciliation.
17. A supported command verifies the Janus namespace without source imports.

## Numbered delivery plan

| Commit | Purpose and observable outcome | Affected files/components | Required validation | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Record lifecycle, reconciliation, and compiled-CLI defects and close the design contract. | B0030 docs; current-task dossier | reproduction evidence; architecture review; diff check | `B0030-C1: Record embedding lifecycle and operator repair defects` |
| C2 | Make record and queue state transitions consistent across provider success, retry, and terminal failure. | `RecordService`; `EmbeddingWorker`; queue writer; focused tests | unit tests; transaction/integration tests; typecheck; diff check | `B0030-C2: Keep embedding record and queue state consistent` |
| C3 | Add deterministic integrity detection and transactional reconciliation for missing, stale, failed, and contradictory states. | embedding reconciliation service; requeue service; tests | focused unit tests; PostgreSQL integration; dry-run validation | `B0030-C3: Reconcile missing and failed embeddings` |
| C4 | Repair compiled command discovery and expose embedding operator commands. | CLI discovery; embedding command modules; adapter tests | source-runner and compiled CLI help; build; fresh-process tests | `B0030-C4: Expose embedding repair commands in compiled CLI` |
| C5 | Add the supported recomputation workflow and operator documentation. | `embeddings recompute`; docs; command tests | dry-run; provider-free integration; configured live-provider smoke test | `B0030-C5: Add supported embedding recomputation workflow` |
| C6 | Validate the complete repair against a fresh fixture and classify the Janus repair. | B0030 evidence; current-task dossier; audit artifacts | focused suite; typecheck; lint; compiled CLI; persistence checks; final review | `B0030-C6: Validate embedding repair and recomputation workflow` |

## Completion evidence requirements

Required evidence before closing B0030:

- focused lifecycle and reconciliation tests;
- fresh PostgreSQL integration coverage for missing, failed, pending, stale, and completed-but-invalid states;
- compiled CLI help proving embedding commands are discoverable;
- dry-run recomputation proving no mutation;
- provider-free recomputation using a deterministic fake provider;
- live OpenRouter smoke test only with explicitly configured credentials; not run because no live
  provider credentials were authorized, and not required for deterministic repair proof;
- Janus verification showing vectors, complete identity metadata, no contradictory states, and explicit exclusions;
- `git diff --check`, typecheck, build, lint, and relevant audits.

## Recommended implementation direction

Make the durable queue the source of truth:

```text
record commit
→ queue row committed atomically
→ worker claims row
→ provider call
→ vector + identity + queue outcome committed atomically
```

The current post-commit inline embedding path permits the observed split-brain state. Removing
it, or making it a thin synchronous wrapper over the same queue/worker state machine, would
prevent future records from leaving the queue in an inconsistent state.

## Status

The defect is reproduced and characterized. C2 makes queue-first processing authoritative:
record writes leave eligible versions pending with an atomic queue row, and `EmbeddingWorker`
owns provider outcomes, retry state, terminal failure state, identity persistence, and error
redaction. C3 adds deterministic, scoped reconciliation with dry-run, policy, stale-lease,
prior-vector, and idempotent queue-repair behavior. C4 now proves source/compiled discovery for
the embedding command family, and C5 adds the supported recomputation workflow with deterministic
fake-provider persistence evidence. C6 completed final cross-criteria validation and recorded
unrelated repository-wide suite limitations without weakening B0030 evidence.

## Research references

- `/home/michael/src/personal/vector/.cline/skills/bugfixes/SKILL.md`
- `/home/michael/src/personal/vector/src/core/storage/RecordService.ts`
- `/home/michael/src/personal/vector/src/core/embeddings/EmbeddingWorker.ts`
- `/home/michael/src/personal/vector/src/core/embeddings/EmbeddingRequeue.ts`
- `/home/michael/src/personal/vector/src/core/embeddings/EmbeddingIdentity.ts`
- `/home/michael/src/personal/vector/src/commands/embeddings-process.command.ts`
- `/home/michael/src/personal/vector/src/commands/embeddings-requeue.command.ts`
- `/home/michael/src/personal/vector/src/commands/embeddings-status.command.ts`
- `/home/michael/src/personal/vector/src/cli/main.ts`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/05/commands.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/05/decisions.md`