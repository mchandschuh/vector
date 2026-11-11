# Phase 5A Audit Matrix

This matrix documents the embedding-infrastructure audit invariants introduced by
Phase 5A (P5A-04, P5A-05, P5A-07). It is **additive**: every row reports against
behavior enforced by the P5A-04 / P5A-05 / P5A-07 / P5A-09 runtime code paths.
P5A-05 is proven: its durable worker-outcome repair has fresh focused, semantic-audit,
and serial full-suite proof. P5A-10's audit-isolation correction is proven. It does not modify
any prior Phase 02/03/04/05A guarantee.

## Rule-record contract

Every row uses the canonical envelope from
[`../02/audit-matrix.md`](../02/audit-matrix.md#rule-record-contract):
`ruleId` / `reasonCode`, `owner` / `timing` / `severity`,
`exactRefs` / `queryBasis`, `proof`, `recovery`. A row is `Implemented` only when
its `audit-manifest.json` mapping names an executable audit owner with fixtures
and audit-step IDs; `Planned` rows document invariants already proven by upstream
rows but have no executable owner. The Phase 5A rows below all meet the
`Implemented` promotion conditions only after their runtime invariants have fresh
named evidence and their executable audit owner is the extended
`audit.semantic-search`. The P5A-05-dependent claims below must be revalidated
after the repaired worker's required semantic/full-suite evidence is available.

## Implemented core embedding invariant ledger

The four `core.embedding.*` rules below are wired into `audit.semantic-search`
in `scripts/test/audit-manifest.json` (with `matrixRuleIds: [...]` listing
exactly those four IDs). The fresh-process operator proof is
`scripts/test/semantic_search_test.js` (invoked via
`node scripts/test/semantic_search_test.js --strict`), which spawns the CLI
against real PostgreSQL via the existing embedding stub server on
`127.0.0.1:<port>`. The audit script's three new invariant blocks
(`WAIT_FOR_EMBEDDING_FLAG`, `EMBEDDINGS_STATUS_AND_ETA`,
`DOCTOR_EMBEDDING_QUEUE_HARD_ERROR`) add nine named audit steps (W1/W2/W3,
E1/E2/E3, D1/D2/D3) exercising these rules end-to-end; the existing
`RETRY_AND_EMBEDDING_LIFECYCLE_ARE_TRUTHFUL` and
`EMBEDDING_FAILURES_ARE_REDACTED_AND_EXCLUDED` blocks exercise queue-first writes,
the supported worker, one provider-internal 429 retry, terminal failure on the canonical
fifth attempt (B10/B10a), and healthy new-version recovery (B12a). P5A-10 introduces no
new `core.*` rules beyond these four, no `module:*` rules, and no edits under
`src/core/`. Generic audit orchestration (`AuditService`) remains unchanged.

| Rule ID | Owner | Timing | Severity | Query / required outcome | Status / required evidence |
| --- | --- | --- | --- | --- | --- |
| `core.embedding.mandatory-coverage` | `core` | `write/audit` | `error` | Every `record_kind ∈ {user, imported}` write (compound/mutation-plan + public `create()`/`update()` + JSONL import) enqueues a single `embedding_queue` row via the canonical `INSERT INTO embedding_queue (record_id, namespace, logical_id) VALUES ($1,$2,$3) ON CONFLICT (record_id) DO NOTHING` shape; no `system`/`schema` write ever creates one; a write is never rejected solely because no embedding provider is configured. The queue row's existence is the durable evidence; the gate predicate in `src/core/embeddings/EmbeddingQueueWriter.ts` (P5A-04 contribution) is the source-of-truth. recovery = if a write was rejected for a missing-queue-row reason, no fix is needed (the row exists by construction); if a write was wrongly rejected, correct the record kind and rerun. Cross-references: `phases/05/decisions.md#P5-D1`, `src/core/storage/RecordService.ts`, `src/core/embeddings/EmbeddingQueueWriter.ts`, `phases/05/persistence.md`. | Implemented — owner `audit.semantic-search` (manifest entry); proven by P5A-04's read-after-write integration tests, semantic owner B3/B3a/B4 (pending queue-first write → supported worker → completed read), and W1 (default `add` returns 0 and has a durable queue row). |
| `core.embedding.bounded-retry` | `core` | `audit` | `error` | An `embedding_queue` row stuck in non-terminal state past its bounded-retry-with-exponential-backoff attempts — i.e. one that should have transitioned to terminal `status='failed'` with `last_error` capturing the provider message but did not. The worker (`src/core/embeddings/EmbeddingWorker.ts`) claims rows via `FOR UPDATE SKIP LOCKED` (P5-D5); after the bounded retry count with exponential backoff (P5-D4) the row transitions to `status='failed'` with `last_error` set. Affected refs name the `embedding_queue` row's `(namespace, logical_id, record_id)` triple. reasonCode `EMBEDDING_RETRY_BOUND_EXCEEDED`; recovery = `vector embeddings requeue --dry-run` to inspect eligible rows, then re-run `vector embeddings process`. Cross-references: `phases/05/decisions.md#P5-D4`, `src/core/embeddings/EmbeddingWorker.ts`, `tests/integration/embeddingQueue.integration.test.ts` T2 (line 205). | Implemented — owner `audit.semantic-search` (manifest entry); proven by T2 fixture (rigged failure → 5 backoff windows → terminal `failed` with `last_error`) and semantic owner B10/B10a (queue-first record placed at attempt 5 → one provider failure → worker reports one terminal failure → read reports `embeddingState='failed'`). B12a separately proves a healthy new version can complete after provider recovery. |
| `core.embedding.concurrent-worker-safety` | `core` | `audit` | `error` | Two concurrent worker processes against a shared backlog double-process a row — i.e. duplicate `completed_at` writes or duplicate `provider_request_id` for the same `record_id`. P5-D5's `FOR UPDATE SKIP LOCKED` claim query prevents this at the database level. The audit invariant is the negative query: `SELECT record_id FROM embedding_queue GROUP BY record_id HAVING COUNT(*) > 1` returns zero rows in steady state. Affected refs name any `record_id` that ever appeared in two workers' completed-set simultaneously. reasonCode `EMBEDDING_DOUBLE_PROCESSING_DETECTED`; recovery = stop one of the duplicate completions' downstream effects; idempotency-by-`record_id` (`ON CONFLICT (record_id) DO NOTHING` in P5A-04's canonical insert) prevents re-embedding, so the duplicate is detectable by audit, not by double-embedding. Cross-references: `phases/05/decisions.md#P5-D5`, `src/core/embeddings/EmbeddingWorker.ts` claim query, `tests/integration/embeddingQueue.integration.test.ts` T3 (line 340). | Implemented — owner `audit.semantic-search` (manifest entry); proven by T3 fixture (two concurrent workers, sum of `processed` equals queue depth exactly once each, negative `GROUP BY … HAVING COUNT(*) > 1` returns zero rows). |
| `core.embedding.doctor-hard-error` | `core` | `audit` | `error` | A `doctor` run that fails to flip `result.ok` to `false` when `!providerConfigured && pendingEmbeddingCount > 0` (the conjunction `src/commands/doctor.command.ts` `embeddingQueueCheck` enforces) — OR a `doctor` run that flips `result.ok` to `false` solely on a `warning`-tier condition (over-broad hardening that conflates "backlog exists" with "broken"). The one-line pointer to `vector embeddings status` must appear in the message. Affected refs name the `embeddingQueue` check. reasonCode `EMBEDDING_QUEUE_HARD_ERROR`; recovery = configure an embedding provider (P5A-09) and re-run `vector embeddings status` to confirm drain. Doctor is read-only; the seeded pending row's status is unchanged after the call. Cross-references: `phases/05/decisions.md#P5-D1`, `phases/05/decisions.md#P5-D6`, `phases/05/validation.md` P5A-07-DOCTOR-HARD-ERROR-NO-PROVIDER-PENDING, `src/commands/doctor.command.ts`, `tests/integration/embeddingStatus.integration.test.ts` T1 (line 176). | Implemented — owner `audit.semantic-search` (manifest entry); proven by T1 fixture (provider absent + one pending → `result.ok === false`, `embeddingQueue.status === 'error'`) plus the new audit steps D1/D2/D3 (D1 provider-absent-no-pending → ok; D2 provider-configured-pending → ok; D3 provider-absent-pending → error) added by P5A-10. |

## Manifest and operator-proof traceability

The four `Implemented` rows above map to `audit.semantic-search` in
`scripts/test/audit-manifest.json` with `matrixRuleIds: [...]` listing exactly
those four IDs. The fresh-process operator proof is `scripts/test/semantic_search_test.js`
(invoked via `node scripts/test/semantic_search_test.js --strict` and indirectly
via `npm run check:audit-manifest` and `npm run check:audit-matrix-coverage`),
which spawns the CLI against real PostgreSQL with the embedding stub server on
`127.0.0.1:<port>` and asserts each named step passes. `scripts/check_audit_matrix_coverage.js`'s
`defaultMatrixPaths` now includes Phase 05, so `npm run check:audit-matrix-coverage`
enforces the four new rows by default (no `--matrix` flag needed). P5A-10
introduces no new `core.*` rules beyond these four, no `module:*` rules, and no
edits under `src/core/`. Generic audit orchestration (`AuditService`) remains
unchanged; the four new operators are core-owned generic Phase 5A invariants,
not SDLC-specific.

### P5A-05 / P5A-10 evidence status

On 2026-09-14 P5A-05 replaced its old queue-only completion path with an
owned-lease outcome transaction that persists the exact record-version embedding
before queue completion. `audit.semantic-search` now performs S0, a non-mutating
active-installation preflight, before it creates or removes any fixture. A
contaminated shared database reports its active installation identities and stops;
a clean serial strict audit passed all existing embedding invariants and teardown.
P5A-05 is proven: after test-fixture recovery commit `59c53c4`, targeted worker
units (17/17), credentialed PostgreSQL T1–T4 (4/4), a serial strict semantic audit,
and a serial credentialed full suite (187 files / 943 tests passed) all passed.

### P5A-10 execution reconciliation

On 2026-09-12, the fresh `node scripts/test/semantic_search_test.js --strict`
operator audit passed against the local PostgreSQL service and embedding stub.
Its final summary proved `WAIT_FOR_EMBEDDING_FLAG`,
`EMBEDDINGS_STATUS_AND_ETA`, `DOCTOR_EMBEDDING_QUEUE_HARD_ERROR`, the existing
the audit uses the existing CLI/runtime behavior only; no P5A-04–P5A-09
production path was changed by P5A-10.
