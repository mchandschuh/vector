# Phase 05 — Embedding observability validation rules (P5A-07)

**Owning rows:** [`../todo.md`](../todo.md) → `P5A-07`, `P5B-12`.
**Phase:** 5A (embedding infrastructure).
**Authoritative command contract:** [`./commands.md`](./commands.md) §"`vector embeddings status` (P5A-07)".
**Authoritative doctor contract:** [`./commands.md`](./commands.md) §"Out of scope for this row" + [`../../../../src/commands/doctor.command.ts`](../../../src/commands/doctor.command.ts).
**Authoritative table:** `embedding_queue` created by [`src/core/storage/postgres/sql/034_embedding_queue.sql`](../../../src/core/storage/postgres/sql/034_embedding_queue.sql).
**Step file:** [`steps/P5A-07-embeddings-status-and-doctor.md`](./steps/P5A-07-embeddings-status-and-doctor.md).

## Purpose

This file captures the Phase 5A observability contract — what
`vector embeddings status` reports and what `doctor`'s new
hard-error check reports — as a small set of rule records. It
follows the rule-record envelope established by
[`../04/validation.md`](../04/validation.md) (Phase 4 precedent)
and the broader Phase 02 / 03 audit-matrix contracts: every row
carries `ruleId` / `owner` / `timing` / `severity` / `exactRefs` /
`proof`. The rules here are the P5-D1 / P5-D3 / P5-D6 invariants
expressed in operator-observable form. They are reported by
`scripts/test/doctor_test.js` (existing audit, extended by P5A-07)
and proven by `tests/integration/embeddingStatus.integration.test.ts`
(new in P5A-07).

P5A-07 introduces no persisted artifacts. No new table, no new
column, no second throughput-rate cache, no module-owned DDL. The
rule records below describe runtime invariants enforced by the
existing `embedding_queue` table and the generic core service
helpers, not new persisted state.

## Rule-record contract

Each rule uses the canonical envelope:

- **`ruleId`** — stable identifier (no row ID re-keying).
- **`owner`** — which generic core service / contract enforces the rule
  (always `core` for P5A-07).
- **`timing`** — when the rule is evaluated (`audit` = at audit time;
  `inline` = on every invocation).
- **`severity`** — `info` (informational), `warning` (operator should
  inspect), `error` (operator must address).
- **`exactRefs`** — the exact source contract enforcing the rule.
- **`proof`** — how the rule is proven; named fixture + audit
  command.

A rule is `Implemented` when the named proof fixture is in
`tests/` and the named audit command exits 0 with the rule's
fixture assertions passing. A rule is `Planned` when the runtime
invariant is enforced by core source but no fixture has yet been
written.

## Implemented rule ledger

| Rule ID | Owner | Timing | Severity | Exact refs / required outcome | Status / required evidence |
| --- | --- | --- | --- | --- | --- |
| `P5A-07-STATUS-REPORTS-QUEUE-DEPTH` | `core` | `inline` | `info` | `vector embeddings status` reports `depth.{pending, inProgress, failed, completed}` counts that match the actual `embedding_queue` row counts by status, scoped by `--namespace` (or global). The depth-count query is a single `SELECT status, COUNT(*)::int AS n FROM embedding_queue [WHERE namespace = ANY($1::text[])] GROUP BY status`; the result rows are mapped 1:1 to the four `depth.*` fields. No skew, no caching, no rounding. The status command does not modify the queue. Affected refs: `src/commands/embeddings-status.command.ts`, `phases/05/commands.md` §"Depth-count query". | Implemented — `tests/integration/embeddingStatus.integration.test.ts` T2 fixture seeds 10 `pending` rows + 0 `completed` rows in one namespace; calls status; asserts `depth.pending === 10`, `depth.completed === 0`. After UPDATE'ing 10 more rows to `completed` with `completed_at = NOW()`, calls status again; asserts `depth.completed === 10`, `depth.pending === 10`. Named read-after-eta-changes assertion: a direct `SELECT status, COUNT(*) FROM embedding_queue WHERE namespace = $1 GROUP BY status` returns the same counts. |
| `P5A-07-STATUS-ETA-DERIVED-FROM-THROUGHPUT-SAMPLE` | `core` | `inline` | `info` | `vector embeddings status` reports `etaSeconds = pending > 0 && throughputPerSecond > 0 ? Math.round(pending / throughputPerSecond) : null`, where `throughputPerSecond = completed_in_window / windowSeconds`. Both inputs come from fresh, non-persisted reads of `embedding_queue` on each invocation: a depth-count query and a throughput-count query (`SELECT COUNT(*) FROM embedding_queue WHERE status='completed' AND completed_at >= NOW() - ($1::int * INTERVAL '1 second')`). No second-rate lookup, no persisted throughput cache, no exponential moving average stored on disk. Cold-start (zero completed rows in window) → `throughputPerSecond = 0` and `etaSeconds = null`; the operator sees "ETA: n/a (no throughput sample)" — the P5-D6 "cold-start is acceptable" rule. Affected refs: `src/commands/embeddings-status.command.ts`, `phases/05/commands.md` §"Throughput calculation" / "ETA calculation". | Implemented — `tests/integration/embeddingStatus.integration.test.ts` T2 fixture proves ETA responds to a synthetic throughput sample without persisted state: (1) initial state = 10 pending + 0 completed → `throughputPerSecond === 0`, `etaSeconds === null`. (2) UPDATE 10 rows to `completed` with `completed_at = NOW()` (simulating the worker's `markComplete` write) → second status call returns `throughputPerSecond === 10/300 ≈ 0.0333...`, `etaSeconds` finite and lower than the no-throughput baseline. The proof shows the in-memory computation responds to a SQL-level change without any persisted throughput table. |
| `P5A-07-DOCTOR-HARD-ERROR-NO-PROVIDER-PENDING` | `core` | `inline` | `error` | `doctor` reports a hard error (not a warning) when no embedding provider is configured while eligible records are pending. The new check `DoctorResult.checks.embeddingQueue` has `status === 'error'` iff `embeddingsReady === false` AND at least one `embedding_queue` row has `status = 'pending'`. The check's `message` is a one-line pointer to `vector embeddings status` (P5-D1's "surfaced as an operator-facing hard error" rule and Phase 5A gate criterion #6). The check is distinct from the existing `DoctorResult.checks.embeddings` warning-tier check, which fires when a provider IS configured but credentials are missing. When the new check fires, `DoctorResult.ok = false` (the check is included in the `[...].every(statusIsOk)` aggregate). When it does NOT fire (provider configured, OR provider absent with no pending rows), `status === 'ok'` and `ok` is unaffected. Affected refs: `src/commands/doctor.command.ts`, `phases/05/commands.md` §"vector embeddings status" pointer rule, `phases/05/decisions.md#P5-D1`, `phases/05/README.md` Phase 5A gate criterion #6. | Implemented — `tests/integration/embeddingStatus.integration.test.ts` T1 fixture proves all three sub-cases: (a) provider absent + 1 pending row → `embeddingQueue.status === 'error'`, `message.includes('vector embeddings status')`, `details.pendingCount === 1`, `ok === false`, `embeddings.status === 'warning'`. (b) provider configured + pending row → `embeddingQueue.status === 'ok'`. (c) provider absent + no pending rows → `embeddingQueue.status === 'ok'`, `embeddings.status === 'warning'`. Named read-after-run assertion: `SELECT status FROM embedding_queue WHERE namespace = $1` returns the seeded `pending` row(s), unchanged (doctor is read-only). Teardown verifies namespace absence. |

## Decision pointers

- [`decisions.md#P5-D1`](./decisions.md) — mandatory embedding for
  `record_kind ∈ {user, imported}`; the queue exists because writes
  are never rejected for missing embeddings. `doctor`'s hard-error
  check is the operator-facing surfacing of this rule.
- [`decisions.md#P5-D3`](./decisions.md) — generic core queue
  ownership; the status command is a core service, not a module-owned
  DDL or scheduling mechanism.
- [`decisions.md#P5-D6`](./decisions.md) — "rolling, non-persisted
  window of recent worker completions" + "cold-start is acceptable".
  The status command implements both rules: throughput is computed
  in-memory; cold-start yields `etaSeconds = null`. The T2 fixture
  proves the required evidence ("a fixture proving the ETA
  calculation responds to a synthetic throughput sample without
  requiring persisted state").

## Manifest and audit traceability

The existing `audit.doctor` audit (`scripts/test/doctor_test.js`)
reports the `DOCTOR_REPORTS_REQUIRED_DIAGNOSTICS` invariant, whose
B2 step enumerates the required check categories. P5A-07 extends that
literal to include `'embeddingQueue'` (one-line diff; no new
invariant added; the audit's `nonGoals` ["automatic repair"] still
hold — doctor reports the error but does not start the worker or move
rows). No new audit script is introduced in this row; P5A-10's
audit-matrix update is a separate ledger row.

The integration test `tests/integration/embeddingStatus.integration.test.ts`
is the executable owner of the three rule records above. Its two
`it(...)` fixtures prove the runtime invariants directly against
real PostgreSQL (`SKIP_INTEGRATION_TESTS=0`). The unit test case in
`tests/unit/commands/doctor.command.test.ts` and the audit script's
extended B2 list are the additional named evidence surfaces.

## Retrieval safety rules (P5B-12)

| Rule ID | Owner | Timing | Severity | Exact refs / required outcome | Status / required evidence |
| --- | --- | --- | --- | --- | --- |
| `P5B-12-AUTHORIZATION-BEFORE-SEMANTIC-EXPANSION` | `core` | `inline` | `error` | Every foreign-namespace semantic seed is passed to the existing `CrossNamespaceAuthorizationPolicy.canTraverse({ requestingNamespace, target })` seam before it can enter bounded expansion. The namespace-local context service fails closed by excluding foreign seeds; authorized foreign traversal remains the existing Phase 04 federated facade. | Implemented — `tests/unit/context/CurrentContextService.test.ts` red-team fixture supplies a 0.99 foreign seed, observes the exact `canTraverse` call, and asserts no secret item is returned. |
| `P5B-12-AUTHORIZATION-BEFORE-DERIVED-MATERIALIZATION` | `core` | `inline` | `error` | Before resolving definition provenance or generating derived content, each foreign assertion endpoint is checked through the same `canTraverse` seam. A denial rejects before document persistence. | Implemented — `tests/unit/retrieval/DerivedRetrievalDocumentService.test.ts` supplies a foreign endpoint with a denied policy and asserts the repository create method is never called. |
| `P5B-12-CACHED-STRUCTURE-SOURCE-TOMBSTONE` | `core` | `inline` | `error` | A deleted/revoked source ID removes every process-local derived structure that names it in `sourceIds`; unaffected structures remain. Search continues to select only current active records. | Implemented — `tests/unit/retrieval/DerivedStructureService.test.ts` tombstones one source and asserts its cached bundle is removed while the independent bundle remains. |

## Explicit non-goals

- No `vector embeddings process` worker change (P5A-05).
- No `--wait-for-embedding` flag change (P5A-06).
- No persisted throughput-rate table, no second-rate lookup, no
  exponential moving average cache.
- No JSONL import embedding reconciliation (P5A-08).
- No provider/model-change requeue procedure (P5A-09).
- No audit-matrix update (P5A-10).
- No retrieval change outside P5B-12's existing-policy wiring and cached-structure tombstone.
- No DDL, no migration, no schema change. `034_embedding_queue.sql`
  stays byte-identical (P5A-02's contribution).
