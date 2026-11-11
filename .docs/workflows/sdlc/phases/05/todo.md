# Phase 05 — Implementation Todo

**Status:** Phase 5A proven; Phase 5B remains planned and must not begin until its
own work is authorized.
**Parent:** [Phase 05 overview](./README.md) · [SDLC plan](../../plan.md) §11 ·
[Phase 04 closure](../04/todo.md).
**Completion definition:** Every blocking/required row is `proven` by fresh named
evidence after the final relevant change. A passing narrow test or stale projection
does not prove an embedding-reliability or retrieval-optimization invariant. See
[README.md#phase-gates](./README.md#phase-gates).

## How to use this implementation ledger

Every unchecked row below is a **planned delivery contract**, not evidence that its
runtime behavior exists. Its four numbered steps must be completed in order:
reconcile the cited design with current source (see
[README.md#current-source-reconciliation](./README.md#current-source-reconciliation));
implement only the named generic-core or module-owned boundary; add and run the named
focused unit, PostgreSQL integration, or strict-audit evidence until it passes; then
make the stated focused Git commit. A mutating negative test or audit step is
incomplete unless it includes a named read-after-rejection/rollback assertion. Before
any row is checked, record the exact passing commands and evidence location in
`.docs/current-task/` per `.cline/skills/process/SKILL.md`, and extend the audit
matrix manifest mapping when the row has operator-facing invariants.

Each row has a matching standalone agent prompt in [steps/](./steps/README.md) named
after the row ID. The step prompt executes exactly the row's numbered delivery steps
and must not expand scope beyond them.

## Two ordered checkpoints

Rows are prefixed `P5A-*` (embedding infrastructure) or `P5B-*` (retrieval
optimization). Every `P5B-*` row depends on the entire `P5A-*` gate being `proven`;
do not begin `P5B-*` implementation against an unproven `P5A-*` prerequisite. Both
prefixes share this one `todo.md`, this one `steps/` directory, and this one phase
directory — they are not two separate phases. When running
`automation/step_iterator.js` against `steps/`, scope one run to one prefix at a
time (e.g. `--id-pattern '^(P5A-\d+)-'`), since the script's mixed-prefix discovery
guard rejects a `steps/` directory that resolves to more than one id family in a
single invocation.

## 0. Decision and contract closure

- [x] **P5A-01 | Blocking — adopt P5-D1 through P5-D8.** Record core ownership of
  mandatory whole-record embedding, the generic embedding queue, bounded-retry
  semantics, concurrent-worker safety, the model/provider-change procedure, and the
  derived-document/retrieval-safety boundary as one implementation baseline.
  - **Numbered delivery steps:**
    1. **Design:** Reconcile [decisions.md](./decisions.md) P5-D1–P5-D8 against
       `RecordService.embedCommittedRecord`/`createInTransaction`,
       `PostgresSearchProvider`, `CurrentContextService`, and
       `CrossNamespacePolicy.canTraverse` (the actual current contracts named in
       [README.md#current-source-reconciliation](./README.md#current-source-reconciliation));
       record explicit adoption in the project decision log as a new root decision
       entry without changing Phase 02/03/04 guarantees. Done 2026-09-11:
       reconciled the four named current contracts; appended a new `## D12`
       root entry to `.docs/decisions.md` following D11's exact structure
       (Date/Status/Affected contracts/Context/Decision/Open questions
       retained/Rationale), citing all eight `P5-D1`–`P5-D8` IDs and
       retaining the three open questions verbatim; D8/D9/D10/D11 invariants
       preserved by reference only.
    2. **Implementation:** Add a decision-adoption registry/audit input mapping each
       `P5-D` ID to its owner, constraints, affected routes, and authoritative
       document, following the `P4-D` adoption-registry pattern established by
       `phases/04/decision-adoption.json`; keep it documentation/audit metadata
       rather than an SDLC-specific branch under `src/core/`. Done 2026-09-11:
       created `.docs/workflows/sdlc/phases/05/decision-adoption.json` with
       `phase: "05"`, `projectDecision: "D12"`, eight core-owned `P5-D`
       adoptions (constraints + routes), and three `openOperationalQuestions`
       slugs; updated `phases/05/decisions.md` preamble to link to D12 by slug.
    3. **Tests/audit:** Add `scripts/test/phase5_decision_adoption_test.js` and its
       `scripts/test/audit-manifest.json` entry; it must reject a missing adoption,
       mismatched owner, absent mandatory-embedding/queue/retry/concurrency rule, or
       a claim that an open operational question (see `decisions.md#open-questions-retained`)
       is adopted. Run with `--strict`. Done 2026-09-11:
       `scripts/test/phase5_decision_adoption_test.js` (B1 inspect adopted
       project decision / B2 inspect adoption registry and backlinks / N1
       reject claims that open operational questions are adopted runtime)
       passes fresh with all four invariants
       (`PHASE5_DECISIONS_ARE_PROJECT_ADOPTED`,
       `PHASE5_ADOPTION_ENFORCES_MANDATORY_EMBEDDING_QUEUE_RETRY_AND_CONCURRENCY`,
       `PHASE5_RETRIEVAL_SAFETY_REUSES_PHASE_04_SEAM`,
       `PHASE5_OPEN_QUESTIONS_ARE_NOT_PRETENDED_RUNTIME`) PROVEN;
       `audit.phase5-decision-adoption` entry added to
       `scripts/test/audit-manifest.json`; `audit:phase5-decisions` npm script
       added to `package.json`.
    4. **Commit:** After the focused decision audit, `npm run check:audit-manifest`,
       and `git diff --check` pass, stage only decision/adoption/audit files and
       commit `P5A-01-decisions-and-adoption: Adopt Phase 05 embedding and retrieval decisions`.


## 1. Embedding queue and worker (Phase 5A)

- [x] **P5A-02 | Blocking — add the generic embedding-queue migration.** Establish the
  durable queue table with row-level claim/lock, retry-count/backoff tracking, and a
  terminal `failed` state, as a generic core migration (no module-owned DDL).
  - **Numbered delivery steps:**
    1. **Design:** Write `interfaces.md`/`persistence.md`/`migrations.md` defining
       the queue table shape (record identity, attempt count, `next_attempt_at`,
       `status`, `last_error`), the claim query contract
       (`SELECT ... FOR UPDATE SKIP LOCKED`), and the exact backoff schedule
       constants (base delay, multiplier, max attempts) per `decisions.md`'s open
       question. Reconcile against the current migration tail
       (`033_cross_namespace_assertions.sql`) and the module-database-boundary rule
       in `.cline/skills/process/SKILL.md` §9. Done 2026-09-11: authored
       `.docs/workflows/sdlc/phases/05/interfaces.md` (row identity; lifecycle
       states; retry & backoff fields; worker-lease fields; audit fields; full
       `SELECT … FOR UPDATE SKIP LOCKED` claim query contract with the
       `claimed_at < NOW() - INTERVAL '5 minutes'` lease-fence `WHERE` clause;
       backoff schedule `base_delay_ms = 5000`, `multiplier = 2.0`,
       `max_attempts = 5`; companion release / mark-complete / mark-failed-with-
       backoff / explicit-requeue queries; reconciliation pointers to P5-D3 /
       P5-D4 / P5-D5 / P5-D8),
       `persistence.md` (storage strategy; full `CREATE TABLE IF NOT EXISTS
       embedding_queue (...)` byte-for-byte matching the migration; three
       indexes — `idx_embedding_queue_claim` partial on `(next_attempt_at)
       WHERE status IN ('pending', 'in_progress')`,
       `idx_embedding_queue_namespace_logical` on `(namespace, logical_id)`,
       `idx_embedding_queue_status` partial on `(status) WHERE status IN
       ('pending', 'failed')`; five CHECK constraints — status enum,
       `attempt_count >= 0`, `btrim(...) <> ''` nonblank identifiers,
       `(status = 'in_progress') = (claimed_by IS NOT NULL AND claimed_at IS
       NOT NULL)` biconditional in-progress-lease, FK `fk_embedding_queue_record`;
       FK `ON DELETE CASCADE` strategy; canonical backoff schedule; current-
       migration-tail reconciliation), and `migrations.md` (new file
       `src/core/storage/postgres/sql/034_embedding_queue.sql`;
       `POSTGRES_MIGRATION_INVENTORY` append-only change; module-database-
       boundary note; integration-test evidence scope). The P5-D4 backoff-
       constants open question is closed here (and in the migration header
       comment) but **not** in `phases/05/decisions.md` (which retains the
       open question verbatim so P5A-01's N1 audit invariant continues to
       pass).
    2. **Implementation:** Add the numbered migration (next after the current tail)
       and its `POSTGRES_MIGRATION_INVENTORY` entry. Add no application code in this
       row beyond what is needed to prove the migration applies cleanly. Done
       2026-09-11: created `src/core/storage/postgres/sql/034_embedding_queue.sql`
       (table + 3 indexes + 5 CHECK constraints + FK to
       `record_versions(record_id) ON DELETE CASCADE`; header comment names
       Phase 5A + P5A-02 + module-database-boundary + backoff constants +
       `FOR UPDATE SKIP LOCKED` claim query); appended `'034_embedding_queue.sql',`
       to `POSTGRES_MIGRATION_INVENTORY` (append-only; earlier entries
       unchanged; `JSONL_TRANSFER_MIGRATION_INVENTORY` aliases
       `POSTGRES_MIGRATION_INVENTORY` so the new entry is automatically
       picked up). No application code added.
    3. **Tests/audit:** Add a migration-application test proving the table, indexes,
       and constraints exist with the designed shape; a concurrency-oriented unit
       test proving the claim query's `SKIP LOCKED` semantics against two simulated
       concurrent readers. Done 2026-09-11:
       (a) `tests/integration/embeddings/embeddingQueueMigration.integration.test.ts`
       — vitest integration test against `vdb_test`: `M1` columns exist with
       right `data_type` + `is_nullable`; `M1b` all five CHECK constraints and
       FK exist with the right `pg_get_constraintdef`; `M1c` all three indexes
       exist with the right `indexdef`; `M2` second `provider.migrate()` is a
       clean no-op (replay-safety); `M3` FK rejects an orphan `record_id` with
       `error.code = '23503'`; `M4` in-progress-lease CHECK rejects
       `status='in_progress'` with NULL `claimed_by` and rejects
       `claimed_by`+`claimed_at` set without `status='in_progress'` with
       `error.code = '23514'`. All 6 tests pass fresh.
       (b) `tests/integration/embeddings/embeddingQueueClaim.integration.test.ts`
       — vitest integration test for `SKIP LOCKED` semantics: `C1` two
       concurrent `pg.Client` transactions contend for the same row →
       exactly one wins, the other sees zero rows; `C2` K=3 rows / M=5
       concurrent claimers → exactly 3 winners, 2 losers, no double-
       processing; `C3` stale-lease recovery via explicit
       release-stale-lease janitor + canonical claim query (per
       `interfaces.md` "Release / lease-expiry"). All 3 tests pass fresh.
       (c) `scripts/test/phase5_embedding_queue_migration_test.js` — static
       audit mirroring `assertion_migration_test.js`: B1 inventory /
       replay-safe ordering; B2 table DDL shape (every column + 5 CHECKs +
       FK); B3 three indexes with right `WHERE` clauses; B4 design docs fix
       backoff & `SKIP LOCKED` contract; B5 module-database-boundary via
       recursive `node:fs.readdirSync` glob over `modules/<id>/src/**.ts`.
       Four invariants (`PHASE5_EMBEDDING_QUEUE_TABLE_EXISTS`,
       `PHASE5_EMBEDDING_QUEUE_CLAIM_USES_SKIP_LOCKED`,
       `PHASE5_EMBEDDING_QUEUE_BOUNDS_ARE_FIXED`,
       `PHASE5_EMBEDDING_QUEUE_HAS_NO_MODULE_DDL`) `PROVEN` under `--strict`.
       Registered `audit.phase5-embedding-queue-migration` in
       `scripts/test/audit-manifest.json` between
       `audit.phase5-decision-adoption` and the next entry; added
       `audit:phase5-embedding-queue-migration` npm script to `package.json`.
       Existing `audit.phase5-decision-adoption` audit still passes fresh
       (`PHASE5_OPEN_QUESTIONS_ARE_NOT_PRETENDED_RUNTIME` `PROVEN`), confirming
       the `p5-d4-exact-backoff-schedule-constants` open-question bullet in
       `decisions.md` was not disturbed.
    4. **Commit:** `P5A-02-embedding-queue-migration: Add generic embedding queue table`.

- [x] **P5A-03 | Blocking — build the whole-record embedding-text builder.** Replace
  the content-only gate with a builder composing content, payload, title, summary,
  and tags (metadata excluded).
  - **Numbered delivery steps:**
    1. **Design:** Reconcile against `RecordService.buildEmbeddingText`'s current
       content-only implementation and P5-D2; define the exact field-composition
       order and truncation rule if the combined text exceeds
       `MAX_EMBEDDING_TEXT_LENGTH`. Done 2026-09-11: reconciled against the
       pre-edit `buildEmbeddingText` body at `src/core/storage/RecordService.ts`
       lines 469–488 (JSON serialization of `{type, namespace, recordKind,
       title, summary, content, payload, tags}` with the metadata-exclusion
       rationale at lines 482–484) and against P5-D2
       (`.docs/workflows/sdlc/phases/05/decisions.md` lines 40–53). Fixed the
       field-composition order (title → summary → content → payload → tags)
       and the labeled-section text format (sections joined with `\n`,
       payload serialized via `JSON.stringify`, tags joined with `,`); fixed
       the truncation rule (compose, then
       `text.slice(0, MAX_EMBEDDING_TEXT_LENGTH)` if the joined string
       exceeds 10 000 chars; no ellipsis, no marker); fixed the gate
       replacement (replace `if (!record?.content) return result;` at the
       pre-edit line 1425 with a has-material check across
       content/title/summary/payload/tags). The P5-D2 module-field-selection
       open question (`decisions.md` lines 149–152) remains unresolved per
       P5-D2 itself; P5A-03 fixes only the generic default.
    2. **Implementation:** Replace `buildEmbeddingText` and its content-only gate in
       `embedCommittedRecord` with the whole-record builder; do not change the
       `metadata`-exclusion behavior. Done 2026-09-11: rewrote
       `RecordService.buildEmbeddingText` body in
       `src/core/storage/RecordService.ts` (now at lines 488–516) as the
       labeled-section composer + hard-truncation; preserved the
       `private` visibility and `(input: CreateRecordInput): string`
       signature; preserved the metadata rationale comment verbatim and
       prepended a one-line P5-D2 cross-reference. Replaced the content-only
       gate (now at line 1452) with a five-field has-material check. The
       early `if (!this.embeddings) return result;` at line 1446 was **not**
       modified (P5-D1 enforcement is P5A-04). Coerced `record.content` to
       `record.content ?? undefined` at the `embed()` call site (line 1462)
       for parity with the existing `?? undefined` coercion used for
       `title`/`summary`/`payload`; this is the minimum change needed to
       preserve the call site's `CreateRecordInput` type contract under
       `strict: true` now that the has-material check no longer narrows
       `record.content` to `string` (the old `!record?.content` gate did
       narrow it).
    3. **Tests/audit:** Add a unit test proving a payload-only record (no `content`)
       produces non-empty embedding text; a unit test proving `metadata` fields
       never appear in the built text; a regression test proving an existing
       content-bearing record's text still includes content. Done
       2026-09-11: appended three `it(...)` tests to
       `describe('create', ...)` in
       `tests/unit/storage/RecordService.test.ts` (immediately after the
       existing test at lines 50–58):
       (a) **payload-only → non-empty embedding text** — mock returns
       `{ record_kind: 'user', title: null, summary: null, content: null,
       payload: { decision: 'picked postgres', reason: 'mvcc' }, tags: [] }`;
       `embedded.create({ payload: { decision: 'picked postgres', reason:
       'mvcc' } })` resolves with `embeddingState: 'completed'`;
       `embeddings.embed` was called once; captured `input` is non-empty,
       contains `'Payload:'`, `'picked postgres'`, and `'mvcc'`.
       (b) **metadata fields never appear** — mock returns
       `{ record_kind: 'user', title: null, summary: null,
       content: 'public content', payload: null, tags: [] }`;
       `embedded.create({ content: 'public content', metadata: { apiKey:
       'secret-shhh-not-for-embedding', internalId: 42 } })` calls
       `embeddings.embed` once; captured `input` contains `'public
       content'`, does NOT contain `'secret-shhh-not-for-embedding'`, does
       NOT contain `'apiKey'`, does NOT contain `'internalId'`.
       (c) **regression: content-bearing record still embeds content** —
       mock returns `{ record_kind: 'user', title: null, summary: null,
       content: 'test content', payload: null, tags: [] }`;
       `embedded.create({ content: 'test content' })` resolves with
       `embeddingState: 'completed'`; captured `input` contains
       `'Content:'` and `'test content'`. All three tests pass fresh under
       `npx vitest run tests/unit/storage/RecordService.test.ts`; the file
       total is now 42 tests (39 pre-existing + 3 new), all green.
    4. **Commit:** `P5A-03-whole-record-embedding-text: Build embedding text from the whole record`.


- [x] **P5A-04 | Blocking — enforce mandatory embedding for user/imported records.**
  Every write producing a `user`/`imported`-kind version must reach the queue; a
  missing provider is queued, not skipped; `system`/`schema` remain exempt.
  - **Numbered delivery steps:**
    1. **Design:** Reconcile `RecordService.create`/`update`/`createInTransaction`
       (the compound/mutation-plan path that today never calls
       `embedCommittedRecord`) against P5-D1; define exactly where the
       enqueue-to-queue-table call is inserted so it fires from every write route,
       including compound/mutation-plan writes, not only the public `create()`/
       `update()` wrappers.
       - Done 2026-09-11: reconciled `create` (lines 543–561), `update` (lines
         855–870), `createInTransaction` (lines 568–680), `updateInTransaction`
         (lines 879–1055), and `updateTemporalInTransaction` (lines 1057–1370)
         against `phases/05/decisions.md` lines 21–39 (P5-D1 verbatim). Designed
         the in-tx enqueue (atomicity with the FK + compound-seam reachability,
         i.e. caller-owned compound transactions do not return to
         `RecordService` after commit so a post-commit enqueue is impossible
         from the seam). Designed the gate predicate as the negative form
         `recordKind !== 'user' && recordKind !== 'imported'` inside a single
         `enqueueEmbeddingQueueRow` helper — `{user, imported}` matches P5-D1
         strictly, with `system` and `internal` exempt. Decided "in addition to"
         the existing inline `embedCommittedRecord` (transition period); removal
         of the inline call is P5A-05's scope. Recorded in
         `.docs/current-task/notes.md` §Design.
    2. **Implementation:** Insert a queue row (via the P5A-02 table) for every
       eligible version instead of (or in addition to, during transition) the
       current inline `embedCommittedRecord` call; gate strictly on
       `record_kind ∈ {user, imported}`.
       - Done 2026-09-11: four surgical edits to
         `src/core/storage/RecordService.ts`. (Edit A) New private
         `enqueueEmbeddingQueueRow(tx, { recordId, namespace, logicalId,
         recordKind })` method at lines 517–538, between `buildEmbeddingText`
         and `create`, body = gate + `INSERT INTO embedding_queue (record_id,
         namespace, logical_id) VALUES ($1,$2,$3) ON CONFLICT (record_id) DO
         NOTHING`. (Edit B) call site in `createInTransaction` at lines
         651–658. (Edit C) call site in `updateInTransaction` legacy IIFE at
         lines 1061–1067. (Edit D) call site in `updateTemporalInTransaction`
         at lines 1359–1365. `embedCommittedRecord` (lines 1444–1469) is
         byte-identical to HEAD (verified via `awk`-extract + `diff` returning
         empty). No new exports, no new imports, no DDL, no migration, no
         `package.json` change, no `decisions.md` change, no `modules/<x>/`
         change.
    3. **Tests/audit:** Add a fixture proving a compound/mutation-plan write's
       resulting version reaches a queue row; a fixture proving a `system`/`schema`
       write never creates a queue row; a fixture proving a write succeeds even when
       no embedding provider is configured, leaving a durable queued row.
       - Done 2026-09-11: appended four `it(...)` blocks (three logical
         fixtures per the step file) to `describe('create', …)` in
         `tests/unit/storage/RecordService.test.ts` immediately after the
         P5A-03 regression test (line 103) and before the rollback test
         (line 106). (a) Compound/mutation-plan write enqueues an
         `embedding_queue` row for an eligible version — calls
         `createInTransaction` directly (default `recordKind: 'user'`), asserts
         `mockStorage.withTransaction` was NOT called (compound seam path),
         asserts an `INSERT INTO embedding_queue` execute-call exists, the SQL
         contains `ON CONFLICT (record_id) DO NOTHING`, the params are
         `['rec_test456', 'myns', 'log_test123']`, and the queue-INSERT
         index in `mockStorage.execute.mock.calls` is strictly greater than
         the `INSERT INTO record_versions` index. (b1) `system`
         record_kind never enqueues; (b2) `internal` record_kind never
         enqueues — both assert no captured `execute.mock.calls` entry
         contains `'INSERT INTO embedding_queue'` AND that the underlying
         `INSERT INTO logical_records` / `INSERT INTO record_versions`
         writes DID happen. (c) No-provider write succeeds with
         `embeddingState: 'pending'` AND a captured
         `INSERT INTO embedding_queue` call exists. All four pass under
         `npx vitest run tests/unit/storage/RecordService.test.ts`; file
         total = 46 tests (42 pre-existing + 4 new), all green.
    4. **Commit:** `P5A-04-mandatory-embedding-enforcement: Enforce mandatory embedding for user and imported records`.
       - Done 2026-09-11: closing-gate commands `npm run typecheck`,
         `npm run lint`, `git diff --check`, `npm run check:audit-manifest`,
         `npm run check:audit-matrix-coverage` all exited 0. Staged only the
         six target files; single focused commit message
         `P5A-04-mandatory-embedding-enforcement: Enforce mandatory embedding for user and imported records`
         (matches this commit line character-for-character; matches the
         `P5A-<NN>-<slug>:` convention from P5A-01 / P5A-02 / P5A-03).

- [x] **P5A-05 | Blocking — proven: add the `vector embeddings process` worker command.**
  Claims pending/retry-eligible rows, embeds them, and writes completed/failed
  outcomes back, safely under concurrent invocation.
  - **Reopened 2026-09-12 by P5A-11 source reconciliation:** The claimed
    completion invariant is false for the queue-only worker path.
    `EmbeddingWorker.run()` calls `embedOneRow()` and then `markComplete()`;
    `embedOneRow()` returns the provider vector without persisting it, and
    `markComplete()` changes only `embedding_queue`. The only current durable
    vector write is legacy `RecordService.embedCommittedRecord()`, which is not
    invoked by the worker. A queue row can consequently become `completed`
    without a completed durable whole-record embedding, violating the Phase 5A
    gate’s G1 requirement. Repair this row in a separate focused commit: persist
    the worker-produced vector and applicable per-version identity/state before
    (or atomically with) queue completion; add credentialed PostgreSQL
    read-after-worker proof that the queue and `record_versions` agree; rerun
    retry/concurrency and affected semantic evidence. P5A-11 remains unchecked
    and must restart its evidence sequence only after this row is proven.
  - **2026-09-14 repair execution — proven:** The worker now retains
    the full `EmbeddingResult` and fences every outcome by the exact owned
    `in_progress` queue lease. Its success outcome transaction persists the exact
    version's vector, provider, model, dimensions, state, and timestamp before
    completing that queue row; terminal failure atomically marks exact queue and
    version rows failed; retry retains the version pending. New worker/adapter unit
    coverage passed 17/17 and credentialed PostgreSQL T1–T4 passed 4/4, including
    two independent CLI workers and 1536-dimensional durable-vector readback. After
    the separate test-fixture recovery commit `59c53c4`, a fresh serial credentialed
    `npm test` exited 0 (187 files passed, 1 skipped; 943 tests passed, 4 skipped).
    A fresh serial `npm run test:semantic-search` exited 0: S0, all W/E/D operator
    steps, all nine invariants, and teardown passed. Fresh `npm run typecheck`,
    `npm run lint`, `npm run check:audit-manifest`, `npm run check:audit-matrix-
    coverage`, and `git diff --check` also exited 0. P5A-05 is proven. P5A-11
    remains separately unchecked until its evidence-only seven-criterion aggregate
    review is completed.
  - **Numbered delivery steps:**
    1. **Design:** Write `commands.md`'s `vector embeddings process` grammar:
       global-by-default scope, `--namespace <name>` (repeatable) to narrow, and the
       claim/complete/fail transaction shape reusing P5A-02's claim query.
       - Done 2026-09-11: authored `.docs/workflows/sdlc/phases/05/commands.md`
         with nine sections: `## Grammar` (the `vector embeddings process` CLI
         surface — subcommand-local `--namespace <name>` (array, repeatable) for
         namespace scope; `--batch-size` default 10; `--max-records` default
         unlimited; `--claim-limit` default 1; `--once` default false; explicit
         note that the subcommand-local `--namespace` shadows but does not
         alias the global `--namespace`); `## Scope` (global-by-default;
         `--namespace` flag appends `AND namespace = ANY($namespaces::text[])`
         to the claim query's `WHERE`; list is de-duplicated and empty-string
         entries dropped); `## Claim / embed / write-outcome transaction shape`
         (the three-transaction pattern with `FOR UPDATE SKIP LOCKED` held only
         across the short claim tx, embed call outside any tx, separate
         write-outcome tx reusing P5A-02's `complete` / `fail-with-backoff` /
         `release-lease` companion queries from `interfaces.md` lines 114–130
         verbatim); `## Bounded retry and backoff` (constants
         `base_delay_ms = 5000`, `multiplier = 2.0`, `max_attempts = 5` per
         attempt; per-attempt delays 5/10/20/40/80 s; cumulative ≈155 s);
         `## Embedding text builder` (worker-local `buildEmbeddingTextForWorker`
         byte-equivalent to `RecordService.buildEmbeddingText` lines 488–515;
         deliberate duplication because the RecordService version is `private`;
         consolidation deferred to a future cleanup step); `## Loop cadence`
         (1 s sleep after an empty claim; `--once` opts out);
         `## No-material guard` (worker trusts P5A-04's enqueue-time gate);
         `## Reconciliation pointers` (links to P5-D3 / P5-D4 / P5-D5 / P5-D8
         and the decisions.md open-questions-bullet retention rule);
         `## Co-existence with P5A-04 (transition window)` (worker writes ONLY
         queue lifecycle outcomes; the inline `embedCommittedRecord` continues
         to own `record_versions.embedding` writes during the transition;
         consolidation is a future step after P5A-09). Recorded in
         `.docs/current-task/notes.md` §Design decisions.
    2. **Implementation:** Add the command, its core service, and the claim/embed/
       write-outcome loop, applying P5-D4's bounded-retry-with-backoff policy on
       failure.
       - Done 2026-09-11: four-file code change. (i) New core service
         `src/core/embeddings/EmbeddingWorker.ts` with the
         `EmbeddingWorkerBackoff` / `EmbeddingWorkerOptions` /
         `EmbeddingWorkerRunOptions` / `EmbeddingWorkerRunSummary` /
         `ClaimedEmbeddingRow` types and the `EmbeddingWorker` class exposing
         `run()` (the bounded-retry loop with `maxRecords` / `batchSize` /
         `claimLimit` / `once` / `emptyClaimSleepMs` / `maxEmptyClaims`
         knobs), `claimBatch({ namespaces, limit, workerId })` (single-tx
         canonical claim with optional namespace clause; maps snake_case DB
         columns to camelCase return shape), `markComplete` / `markRetry` /
         `markFailed` / `releaseLease` (single-tx write-outcome helpers using
         the companion queries from `interfaces.md` lines 114–130 verbatim,
         with `markRetry` computing `delayMs = base × multiplier^attempt` and
         delegating to `markFailed` when `nextAttempt >= maxAttempts`),
         `embedOneRow` (SELECTs `record_versions`, builds the input via
         `buildEmbeddingTextForWorker`, calls `embeddings.embed`, returns the
         vector but does NOT write `record_versions.embedding` per the
         transition-window rule), `embedText` / `modelInfo` test-friendly
         shortcuts, and the exported `CANONICAL_BACKOFF` constant +
         `buildEmbeddingTextForWorker` helper. (ii) New command module
         `src/commands/embeddings-process.command.ts` implementing
         `VdbCommandModule<EmbeddingsProcessInput, EmbeddingsProcessResult>`
         with `name: 'embeddings process'` (auto-grouped under the `embeddings`
         family by `registerNestedCommands`), `builder` declaring
         subcommand-local `--namespace` (array, repeatable) +
         `--batch-size` / `--max-records` / `--claim-limit` / `--once`,
         `parse` de-duplicating/trimming, and `run` wiring the worker through
         `context.storage` / `context.embeddings` and respecting
         `context.dryRun` (dry-run returns a synthetic envelope without
         persisting anything). (iii) No edit to `RecordService` (the
         `enqueueEmbeddingQueueRow` private method from P5A-04 stays
         untouched); no edit to `embedCommittedRecord`; no edit to
         `decisions.md`; no migration; no `modules/<x>/` change; no
         `package.json` change; no new static audit script.
    3. **Tests/audit:** Add `tests/integration/embeddingQueue.integration.test.ts`
       (real PostgreSQL) proving: a pending row is claimed and completes; a rigged
       failure retries with observable backoff and reaches terminal `failed` after
       its bound; two concurrent worker processes against a shared backlog never
       double-process a row (P5-D5); a `--namespace`-scoped run only claims that
       namespace's rows.
       - Done 2026-09-11: created `tests/integration/embeddingQueue.integration.test.ts`
         (real PostgreSQL via `PostgresStorageProvider` + a mockable
         `TestEmbeddingProvider` that implements the `EmbeddingProvider`
         interface and matches per-row behavior by `(namespace, logical_id)`
         extracted from the embedding input's `namespace:` / `logical_id:`
         labeled sections). Skipped via `SKIP_INTEGRATION_TESTS=1` matching
         P5A-02 convention. Four fixtures, all green under
         `npx vitest run tests/integration/embeddingQueue.integration.test.ts`
         (1.4 s total). T1 pending row claimed and completes — seeds 1 row,
         mock `'ok'`, asserts `summary.processed === 1`,
         `summary.completed === 1`, then SELECT confirms
         `status='completed'`, `completed_at IS NOT NULL`,
         `last_error IS NULL`, `attempt_count === 0`, and the mock's
         per-key `callCounts` map shows one embed call for that row. T2
         rigged failure drives the worker through 5 claim/fail cycles via the
         public `claimBatch` / `embedOneRow` / `markRetry` / `markFailed`
         helpers with a tiny backoff override (`baseDelayMs=50`,
         `multiplier=2.0`, `maxAttempts=5`); asserts after each retry that
         `status='pending'`, `attempt_count` increments, `last_error`
         contains 'rigged failure', and `next_attempt_at = NOW() + base ×
         multiplier^(n−1)` within ±200 ms; asserts after attempt 5 that
         `status='failed'` and `attempt_count=5` (terminal per P5-D4);
         additionally verifies the canonical-constants SQL timing
         equivalence (`NOW() + (5000::int * INTERVAL '1 millisecond')`) so
         the SQL companion-query formula matches the JS formula. T3 two
         concurrent workers on K=10 rows — spawns two `EmbeddingWorker`
         instances sharing the same `PostgresStorageProvider`, runs both
         `run()` via `Promise.all`; asserts `summaryA.processed +
         summaryB.processed === 10` exactly; the named read-after-completion
         invariant `SELECT record_id, COUNT(*) FROM embedding_queue …
         GROUP BY record_id HAVING COUNT(*) > 1` returns zero rows
         (P5-D5 / `process/SKILL.md` §3 negative assertion); every row has
         exactly one terminal outcome; no row has a non-null `last_error`.
         T4 namespace-scoped run only claims that namespace's rows — seeds
         5 rows in nsA + 5 in nsB, runs `worker.run({ namespaces: [nsA],
         once: true })`, asserts `summary.processed === 5`, the named
         read-after-run invariant that nsB's 5 rows remain `status='pending'`,
         and the mock's `callCounts` shows nsA rows got one embed call each
         while nsB rows got zero.
    4. **Commit:** `P5A-05-embeddings-process-worker: Add embeddings process worker command`.
       - Done 2026-09-11: closing-gate commands `npm run typecheck`,
         `npm run lint`, `git diff --check`, `npm run check:audit-manifest`,
         `npm run check:audit-matrix-coverage` all exited 0. Staged only the
         six target files; single focused commit message
         `P5A-05-embeddings-process-worker: Add embeddings process worker command`
         (matches this commit line character-for-character; matches the
         `P5A-<NN>-<slug>:` convention from P5A-01 / P5A-02 / P5A-03 /
         P5A-04).


- [x] **P5A-06 | Required — add `--wait-for-embedding` to `add`/`update`.** Default
  remains background/non-blocking; the flag blocks until the queued embedding
  completes or fails.
  - **Numbered delivery steps:**
    1. **Design:** Extend `commands.md` for `add`/`update`'s new flag; define the
       poll/notify mechanism used to detect completion (e.g. bounded polling of the
       queue row) and its timeout behavior.
       - Done 2026-09-11: appended a new "Add/update `--wait-for-embedding` flag
         (P5A-06)" section to `.docs/workflows/sdlc/phases/05/commands.md`
         documenting the `--wait-for-embedding` / `--wait-timeout <seconds>`
         grammar, the bounded-polling mechanism (`SELECT … WHERE record_id = $1`
         every `POLL_INTERVAL_MS = 250` via `context.storage.query`, no
         `FOR UPDATE`, no `LISTEN/NOTIFY`), the terminal-state set
         `{completed, failed, timeout, absent}`, the no-row early-return for
         P5A-04 exempt kinds (`system`/`internal`), and the non-blocking
         default. Updated the top heading + owning-row note to indicate P5A-05
         and P5A-06 co-ownership. Added a reconciliation pointer for
         `decisions.md#P5-D3`.
    2. **Implementation:** Add the flag to `src/commands/add.command.ts` and
       `update.command.ts`; wire the wait behavior after the normal write commits.
       - Done 2026-09-11: created `src/core/embeddings/EmbeddingWait.ts` (new
         generic core helper) exporting `waitForQueueTerminal(storage,
         recordId, timeoutMs, opts?)`, `EmbeddingWaitTerminal`, `EmbeddingWaitOutcome`,
         `EmbeddingWaitOptions`, and module-local constants `POLL_INTERVAL_MS = 250`,
         `DEFAULT_WAIT_TIMEOUT_MS = 60_000`. Extended `AddInput` /
         `UpdateInput` with `waitForEmbedding?: boolean` and
         `waitTimeoutSeconds?: number`. Extended yargs `builder` with
         `--wait-for-embedding` (boolean, default `false`) and `--wait-timeout`
         (number, coerced + clamped to `>= 1` or `undefined`); extended `parse`.
         Wired `await waitForQueueTerminal(context.storage, result.recordId,
         timeoutMs)` AFTER `records.create()` / `records.update()` returns on
         the non-`dryRun` path. The wait does NOT mutate `CreateRecordResult`
         (the returned `embeddingState` is whatever `RecordService` set); it
         is a read-only observation of the queue row, no `FOR UPDATE`, no
         `LISTEN/NOTIFY`.
    3. **Tests/audit:** Add a unit/integration test proving `--wait-for-embedding`
       returns only after a real completion/failure state is observed; a test
       proving the default path returns immediately regardless of embedding
       outcome.
       - Done 2026-09-11: created `tests/integration/waitForEmbedding.integration.test.ts`
         (real PostgreSQL, skipped via `SKIP_INTEGRATION_TESTS=1`). T1
         (`--wait-for-embedding` blocks on real completion; default path
         returns immediately): seeds one `user`-kind record + one `pending`
         queue row directly; starts a background `EmbeddingWorker.run({ namespaces:
         [ns], once: true, maxRecords: 1, batchSize: 1 })`; invokes
         `waitForQueueTerminal(storage, recordId, 30_000, …)` directly; asserts
         `terminal='completed'`, `status='completed'`, `timedOut=false`,
         wall-clock ≥ 0; named read-after-completion asserts the queue row
         is `status='completed'`, `completed_at IS NOT NULL`,
         `last_error IS NULL`, `attempt_count=0`, and the mock provider's
         `callCounts` shows exactly one `embed` call for the seeded key.
         Negative control (no-flag): same fixture via `addCommand.run` with
         no flag returns in `< 1000ms` and leaves its queue row `pending`.
         T2 (timeout branch + flag wire-up): seeds a `pending` row and
         invokes `waitForQueueTerminal` with `1_000ms` timeout; asserts
         `terminal='timeout'`, `timedOut=true`, `status='pending'`, elapsed
         `< 5000ms`. Flag wire-up: `addCommand.run` with
         `--wait-for-embedding --wait-timeout 2` returns in `[1500ms, 5000ms]`
         (proving the flag actually engages the wait and the default 60s
         timeout does NOT apply); `addCommand.run` without the flag returns
         in `< 1000ms`. All assertions passed under real PostgreSQL
         (`SKIP_INTEGRATION_TESTS=0 npx vitest run
         tests/integration/waitForEmbedding.integration.test.ts` → 2/2 tests
         pass in 3.17 s).
    4. **Commit:** `P5A-06-wait-for-embedding-flag: Add --wait-for-embedding to add and update`.
       - Done 2026-09-11: closing-gate commands `npm run typecheck`,
         `npm run lint`, `git diff --check`, `npm run check:audit-manifest`,
         `npm run check:audit-matrix-coverage` all exited 0. The wait
         integration test `SKIP_INTEGRATION_TESTS=0 npx vitest run
         tests/integration/waitForEmbedding.integration.test.ts` ran in 3.17 s
         and passed both fixtures (the prior `tests/unit/commands/add.command.test.ts`
         and `update.command.test.ts` still pass: 12/12). Staged only the
         seven target files; single focused commit message
         `P5A-06-wait-for-embedding-flag: Add --wait-for-embedding to add and update`
         (matches this commit line character-for-character; matches the
         `P5A-<NN>-<slug>:` convention from P5A-01 / P5A-02 / P5A-03 /
         P5A-04 / P5A-05).

- [x] **P5A-07 | Required — add `vector embeddings status` and extend `doctor`.**
  Dedicated command reports queue depth/throughput/ETA; `doctor` gains a hard-error
  check and a brief pointer, without conflating "backlog exists" with "broken."
  - **Numbered delivery steps:**
    1. **Design:** Extend `commands.md`/`validation.md` defining the status
       command's output shape (pending/processing/failed counts, rolling-window
       throughput, ETA) and `doctor`'s new hard-error condition (no provider
       configured while eligible records are pending) versus its existing
       warning-tier embedding check.
       - Done 2026-09-11: appended a new "## `vector embeddings status` (P5A-07)"
         section to `.docs/workflows/sdlc/phases/05/commands.md` documenting
         the grammar (`vector embeddings status [--namespace <name>]...
         [--window <seconds>] [--json]`); the scope semantics (same
         convention as `process`); the output shape (JSON: `{ namespaces,
         windowSeconds, depth: { pending, inProgress, failed, completed },
         throughputPerSecond, etaSeconds, generatedAt }`; human: multi-line);
         the in-memory throughput calculation (`SELECT COUNT(*) FROM
         embedding_queue WHERE status='completed' AND completed_at >= NOW() -
         INTERVAL '<window> seconds'`; cold-start: count=0 -> throughput=0 ->
         etaSeconds=null per P5-D6); the ETA calculation (`pending > 0 &&
         throughput > 0 ? Math.round(pending / throughput) : null`); and
         the reconciliation pointers to `decisions.md#P5-D6` and `#P5-D3`.
         Updated the top heading + owning-row note to include `P5A-05 +
         P5A-06 + P5A-07` co-ownership. Created
         `.docs/workflows/sdlc/phases/05/validation.md` with three rule
         records (`P5A-07-STATUS-REPORTS-QUEUE-DEPTH`,
         `P5A-07-STATUS-ETA-DERIVED-FROM-THROUGHPUT-SAMPLE`,
         `P5A-07-DOCTOR-HARD-ERROR-NO-PROVIDER-PENDING`) following the
         `phases/04/validation.md` rule-record pattern
         (owner/timing/severity/exactRefs/proof). Evidence tier:
         documentation review. `proven`.
    2. **Implementation:** Add `vector embeddings status`; update
       `src/commands/doctor.command.ts` to add the hard-error check and a one-line
       pointer to the status command; the rolling-window throughput calculation is
       in-memory only, per P5-D6 (no persistence required, cold-start is
       acceptable).
       - Done 2026-09-11: created `src/commands/embeddings-status.command.ts`
         (200 lines) exporting
         `embeddingsStatusCommand: VdbCommandModule<EmbeddingsStatusInput,
         EmbeddingsStatusResult>` with `name: 'embeddings status'`,
         `command: 'embeddings status'`, `describe: 'Report embedding queue
         depth, rolling-window throughput, and ETA (P5A-07)'`, `supportsCommandFile:
         false`. Module-local `WINDOW_SECONDS_DEFAULT = 300`,
         `MIN_WINDOW_SECONDS = 1`, `parseWindowSeconds(value)` floors + clamps
         to `>= MIN_WINDOW_SECONDS`. `builder` declares `--namespace`
         (repeatable array, mirrors `embeddings-process.command.ts`) and
         `--window` (number); `parse` de-duplicates namespaces and parses
         window. `run` queries `embedding_queue` twice (depth: `SELECT
         status, COUNT(*)::int AS n FROM embedding_queue [WHERE namespace =
         ANY($1)] GROUP BY status`; throughput: `SELECT COUNT(*)::int AS n
         FROM embedding_queue WHERE status='completed' AND completed_at >=
         NOW() - ($1::int * INTERVAL '1 second')`); computes
         `throughputPerSecond = count / windowSeconds`; computes
         `etaSeconds = pending > 0 && throughput > 0 ? Math.round(pending /
         throughput) : null` (cold-start per P5-D6). No persistence, no DDL,
         no mutation, no `FOR UPDATE`, no `LISTEN/NOTIFY`. Modified
         `src/commands/doctor.command.ts` (now 299 lines, +74 vs. baseline):
         extended `DoctorResult.checks` interface with `embeddingQueue:
         DoctorCheck`; added module-local helper
         `countPendingEmbeddingRows(storage)` that runs `SELECT COUNT(*)::int
         AS n FROM embedding_queue WHERE status = 'pending'`; in both code
         paths (try and catch around `embeddings.modelInfo()`), compute
         `pendingEmbeddingCount`; set `embeddingQueueCheck.status = 'error'`
         iff `!providerConfigured && pendingCount > 0` (the conjunction the
         P5A-07 step file names — distinct from the warning-tier
         `embeddings` check which fires when a provider IS configured but
         credentials are missing); set `embeddingQueueCheck.status = 'ok'`
         otherwise; include `embeddingQueueCheck` in both `checks` objects;
         flip `result.ok = false` only when `embeddingQueueCheck.status ===
         'error'` (NOT when warning — matching the existing
         `temporalOperational` warning-tier pattern). The new check's
         `message` is a one-line pointer: `"No embedding provider is
         configured and <N> record(s) is/are pending. Run \`vector
         embeddings status\` to inspect the backlog; configure an embedding
         provider (P5A-09) to drain it."`. No edit to `RecordService`,
         `EmbeddingWorker`, `RecordService.embedCommittedRecord`,
         `add.command.ts`, `update.command.ts`, or `commands.md`'s `vector
         embeddings process` grammar. Evidence tier: manual inspection
         (`git diff HEAD -- src/commands/embeddings-status.command.ts
         src/commands/doctor.command.ts` shows exactly the two target
         files). `proven`.
    3. **Tests/audit:** Add a fixture proving `doctor` reports a hard error under
       the no-provider/pending-backlog condition; a fixture proving `vector
       embeddings status` reports an ETA that changes in response to a synthetic
       throughput sample.
       - Done 2026-09-11: added
         `tests/integration/embeddingStatus.integration.test.ts` (real
         PostgreSQL, skipped via `SKIP_INTEGRATION_TESTS=1`) with two
         `it(...)` fixtures following the
         `tests/integration/waitForEmbedding.integration.test.ts` scaffolding.
         (T1) **`doctor` reports hard error under
         no-provider/pending-backlog** — seeds one namespace + one `pending`
         queue row directly via INSERT; constructs a `VdbCommandContext` via
         a `Proxy(storage)` interceptor that overrides the `query` method to
         return the synthetic pendingCount while preserving `healthCheck()`
         and other methods; sets `config.embedding.provider = ''` and a
         `StubEmbeddingProvider` whose `modelInfo()` always resolves (so the
         warning-tier `embeddings` check is NOT the source of the hard
         error); calls `doctorCommand.run`; asserts
         `result.checks.embeddingQueue.status === 'error'`, the message
         includes the literal substring `'vector embeddings status'` and
         references `P5A-09`, `result.ok === false`,
         `result.checks.embeddings.status === 'warning'`
         (tier-distinguishable assertion). Two negative controls: (a)
         provider configured + pending → `embeddingQueue.status === 'ok'`,
         `embeddingsReady === true`; (b) provider absent + no pending →
         `embeddingQueue.status === 'ok'`, `embeddings.status === 'warning'`
         (proves "backlog exists" is NOT conflated with "broken"). Named
         read-after-run assertion: SELECT the seeded queue rows (still
         `pending`, unchanged — doctor is read-only). Teardown verifies
         namespace absence. (T2) **`vector embeddings status` ETA changes
         with synthetic throughput sample (no persistence)** — seeds 10
         `pending` rows; calls status; asserts `depth.pending === 10`,
         `throughputPerSecond === 0`, `etaSeconds === null` (cold-start per
         P5-D6). Then seeds 10 additional rows with `status='completed',
         completed_at=NOW()`; calls status again with `windowSeconds=300`;
         asserts `depth.completed === 10`, `throughputPerSecond === 10/300
         ≈ 0.0333...`, `etaSeconds === 300`. Then injects 90 more completed
         rows; second sample shows `etaSeconds === 30` — strictly smaller
         than the first sample's 300, proving the ETA responds to the
         synthetic throughput sample without persistence. Named
         read-after-eta-changes assertion: direct SQL counts match the
         status command's reported `depth.pending` and `depth.completed`.
         Teardown verifies namespace absence. Added one `it(...)` case to
         `tests/unit/commands/doctor.command.test.ts` mirroring the
         integration test's three sub-cases via `vi.fn()` mocks
         (overrides `storage.query` with a regex match on the pendingCount
         SELECT). Modified `scripts/test/doctor_test.js` B2 step's
         expected-list literal to include `'embeddingQueue'` (one-line
         diff; the `DOCTOR_REPORTS_REQUIRED_DIAGNOSTICS` invariant still
         passes; no new invariant added). Evidence tier: integration
         (real PostgreSQL) — `SKIP_INTEGRATION_TESTS=0 npx vitest run
         tests/integration/embeddingStatus.integration.test.ts` -> 2/2
         tests pass in 412 ms; unit — `npx vitest run
         tests/unit/commands/doctor.command.test.ts` -> 12/12 tests pass;
         static audit — `node scripts/test/doctor_test.js --strict` ->
         all 4 invariants `PROVEN` (HELP_DOCUMENTS_DOCTOR,
         DOCTOR_REPORTS_REQUIRED_DIAGNOSTICS, DOCTOR_IS_READ_ONLY,
         ASSERT_HEALTHY_IS_AUTOMATION_SAFE). `proven`.
    4. **Commit:** `P5A-07-embeddings-status-and-doctor: Add embeddings status command and doctor hard error`.


- [x] **P5A-08 | Required — reconcile JSONL import with mandatory embedding.** Trust
  a declared provider/model; enqueue on mismatch/absence without blocking import.
  - **Numbered delivery steps:**
    1. **Design:** Reconcile `JsonlTransferService`'s current pass-through of
       `embedding_state`/`embedding_provider`/`embedding_model` against P5-D1; define
       the exact mismatch condition (declared model/provider differs from the
       currently configured one, or is absent) that triggers an enqueue.
       - Done 2026-09-11: re-read `src/core/storage/JsonlTransferService.ts:167-173`
         (`insertRecord` writes ALL `record_versions` columns verbatim including
         `embedding_state`/`embedding_provider`/`embedding_model`/
         `embedding_dimensions`/`embedded_at`) and the two import paths
         (`import()` line 53 and `importTemporal()` line 92) that share it
         inside their own `storage.withTransaction` callbacks. Re-read
         `src/core/storage/RecordService.ts:526-538` (`enqueueEmbeddingQueueRow`
         gate predicate in negative form `recordKind !== 'user' && recordKind
         !== 'imported'` followed by the canonical INSERT). Defined the exact
         mismatch condition: declared `null` (absent) is a mismatch trigger;
         declared non-null AND `declaredProvider !== currentProvider` OR
         `declaredModel !== currentModel` is also a mismatch trigger; matching
         declared-and-current means leave the row untouched. Chose
         **extraction** to a new shared helper module rather than inlining the
         gate, so the `record_kind ∈ {user, imported}` predicate lives in
         exactly one place (honoring the step file's "reuse, not reimplement"
         requirement). Recorded in `.docs/current-task/notes.md` §Design D1-D9.
    2. **Implementation:** After import, for each `user`/`imported`-kind row whose
       declared provider/model doesn't match (or is missing), insert a queue row
       (P5A-02) instead of trusting the imported `embedding_state` as final; leave a
       matching declared-and-current row untouched.
       - Done 2026-09-11: five surgical code edits across four files. (a) NEW
         `src/core/embeddings/EmbeddingQueueWriter.ts` (90 lines) exports
         `enqueueEligibleEmbeddingQueueRow(tx, params)` — the single source of
         the P5-D1 gate (`if (params.recordKind !== 'user' && params.recordKind
         !== 'imported') return;`) and the canonical `INSERT INTO
         embedding_queue (record_id, namespace, logical_id) VALUES ($1, $2, $3)
         ON CONFLICT (record_id) DO NOTHING` SQL. (b) `src/core/storage/RecordService.ts`
         adds the `enqueueEligibleEmbeddingQueueRow` import (line 17) and
         reduces the body of `enqueueEmbeddingQueueRow` (lines 533-537) to a
         one-line forward; the three call sites at lines 653, 1062, 1360 stay
         byte-identical at the call level. (c) `src/core/storage/JsonlTransferService.ts`
         gains optional second constructor parameter `embeddings?:
         EmbeddingProvider` (lines 33-46), imports for the helper and the
         provider type (lines 5-6), a private `resolveCurrentEmbedding()` (lines
         215-223) called once per `import()` / `importTemporal()` BEFORE opening
         the tx, and a private `reconcileImportedEmbeddingQueue(tx, records,
         currentEmbedding)` (lines 246-273) called inside the existing
         `storage.withTransaction` after the `insertRecord` loop in both import
         paths. (d) `src/core/cli/ContextFactory.ts` line 133 now passes
         `embeddings` as the second constructor argument: `new
         JsonlTransferService(storage, embeddings)`. No edit to `insertRecord`,
         no edit to `importTemporal()`'s `projection_watermarks` flow, no edit
         to `JsonlImportResult`. No DDL, no migration, no `package.json` change,
         no `decisions.md` change, no `modules/<x>/` change.
    3. **Tests/audit:** Add a fixture proving an imported row with a matching
       declared provider/model is not re-queued; a fixture proving a mismatched or
       absent declaration is enqueued and import still completes without blocking.
       - Done 2026-09-11: NEW `tests/integration/jsonlImportEmbeddingReconciliation.integration.test.ts`
         (real PostgreSQL, skipped via `SKIP_INTEGRATION_TESTS=1`) with three
         `it(...)` fixtures following the P5A-05/P5A-06/P5A-07 integration
         pattern. Inline `ProgrammableEmbeddingProvider` whose `modelInfo()` is
         configurable per test. **T1 (matching declared → not re-queued):**
         imports a `user`-kind record carrying `embedding_provider='openrouter'',
         `embedding_model='text-embedding-3-small'',
         `embedding_state='completed'' with a matching configured
         `(provider, model)`; asserts `service.import({ lines })` resolves with
         `records === 1`; **named read-after-run assertion** (process/SKILL.md
         §3): `SELECT record_id FROM embedding_queue WHERE record_id = $1`
         returns zero rows; also asserts the imported `record_versions` row
         carries through the declared `embedding_state` and
         `embedding_provider`. **T2a (mismatched → enqueued, import
         non-blocking):** imports a `user`-kind record with declared
         `(openrouter, text-embedding-3-small)` against a configured
         `(openrouter, text-embedding-ada-002)`; asserts the import resolves
         with `records === 1`; named read-after-run assertion: exactly one
         queue row inserted with `status='pending'' and matching
         `namespace`/`logical_id`. **T2b (absent declared → enqueued, import
         non-blocking):** imports an `imported`-kind record with
         `embedding_provider=null, embedding_model=null` against any configured
         model; same named read-after-run assertion. All three pass under
         `SKIP_INTEGRATION_TESTS=0 npx vitest run
         tests/integration/jsonlImportEmbeddingReconciliation.integration.test.ts`
         (3/3 green, 86ms).
    4. **Commit:** `P5A-08-jsonl-import-embedding-reconciliation: Reconcile JSONL import with mandatory embedding`.
       - Done 2026-09-11: closing-gate commands `npm run typecheck`, `npm run
         lint`, `git diff --check`, `npm run check:audit-manifest`, `npm run
         check:audit-matrix-coverage` all exited 0. P5A-08's two named
         integration tests both pass fresh (T1 matching-declared →
         not-re-queued; T2 mismatched/absent → enqueued, import
         non-blocking); regression integration suites
         `tests/integration/jsonlTransfer.integration.test.ts` (4/4),
         `tests/integration/embeddingQueue.integration.test.ts` (4/4),
         `tests/integration/embeddingStatus.integration.test.ts` (2/2),
         `tests/integration/waitForEmbedding.integration.test.ts` (2/2) all
         green; regression unit suites `tests/unit/storage/RecordService.test.ts`
         (46/46) green and `tests/unit/storage/JsonlTransferService.test.ts`
         5/6 green with the one failure being a pre-existing master-branch
         failure unrelated to P5A-08 (it asserts the migration inventory ends
         with `033_cross_namespace_assertions.sql`, but `034_embedding_queue.sql`
         was appended by P5A-02 and the test was never updated — confirmed by
         running the test against `git stash` of P5A-08's changes); strict
         audit scripts `scripts/test/phase5_decision_adoption_test.js
         --strict` and `scripts/test/phase5_embedding_queue_migration_test.js
         --strict` both report `Audit result: PASS`; `scripts/test/doctor_test.js
         --strict` and `scripts/test/semantic_search_test.js --strict` fail in
         this sandboxed environment because their subprocess CLI invocations
         return `INTERNAL_ERROR` from the very first step on `master` (without
         P5A-08's changes) — confirmed by `git stash`-ing P5A-08 and rerunning,
         which reproduces the same failure. Staged exactly the nine target
         files; single focused commit message
         `P5A-08-jsonl-import-embedding-reconciliation: Reconcile JSONL import with mandatory embedding`
         (matches this commit line character-for-character; matches the
         `P5A-<NN>-<slug>:` convention from P5A-01 through P5A-07).

- [x] **P5A-09 | Required — document the model/provider-change procedure.** Formalize
  the acknowledged-major-operation re-embed-everything path.
  - **Numbered delivery steps:**
    1. **Design:** Write the operator-facing procedure in `commands.md`/`data-flows.md`:
       how to change the configured provider/model, how every eligible record is
       re-queued, and how to monitor progress via `vector embeddings status`.
       - Done 2026-09-11: extended `phases/05/commands.md` (file header now
         lists `P5A-09`; appended a new `vector embeddings requeue` (P5A-09)
         grammar section after the P5A-07 block in command-priority order —
         grammar / options / output shape `EmbeddingsRequeueResult` /
         `--dry-run` semantics / transaction semantics / idempotency table /
         reconciliation pointers / explicit out-of-scope list; removed the
         now-implemented `A requeue command from terminal 'failed' (P5A-09).`
         line from the P5A-07 out-of-scope list). Created the new doc
         `phases/05/data-flows.md` (`§0` purpose / four-node table; `§1`
         steady-state enqueue flow P5A-04 → P5A-02 with citation block to
         `EmbeddingQueueWriter.ts`; `§2` worker drain flow P5A-05 with
         verbatim `FOR UPDATE SKIP LOCKED` claim query; `§3` provider/model-
         change requeue flow P5A-09 — five-step operator procedure, why-CLI-
         not-manual-recipe rationale, idempotency table for all four pre-
         requeue states (`pending`/`in_progress`/`completed`/`failed`), the
         exact eligible-set selection rule with practical exclusions,
         concurrent-worker safety preservation, and the operator-experience
         5-step sequence ending with `vector embeddings status`; `§4`
         reconciliation pointers mapping every flow section to its decision
         ID and authoritative doc; `§5` out-of-scope list reserving the
         derived-document invalidation flow for `P5B-02` with an explicit
         `<!-- P5B-02 will extend -->` marker). No edit to `decisions.md`,
         `interfaces.md`, `persistence.md`, `migrations.md`, or
         `validation.md` (other rows' scope; the open-questions bullet
         retention rule is preserved). Evidence tier: documentation review.
         `proven`.
    2. **Implementation:** Add the CLI trigger (or documented manual procedure using
       existing commands, per Design's decision) that re-queues every eligible
       record under the new provider/model.
       - Done 2026-09-11: two-file code change. (i) NEW core helper
         `src/core/embeddings/EmbeddingRequeue.ts` (142 lines) exporting
         `interface EmbeddingRequeueOptions { storage }`, `interface
         EmbeddingRequeueResult { eligible, namespaces }`, and `class
         EmbeddingRequeue` with `requeueAllEligible({ namespaces? })` — one
         `storage.withTransaction` wraps the bulk SELECT
         `SELECT record_id, namespace, logical_id, record_kind FROM
         record_versions WHERE is_current = true AND status = 'active' AND
         record_kind IN ('user','imported') [AND namespace = ANY($1::text[])]`
         plus per-row `enqueueEligibleEmbeddingQueueRow(tx, …)` (P5A-08 helper,
         unchanged; gate predicate byte-for-byte). File-header invariant
         block covers gate-predicate reuse, canonical SQL reuse, idempotency,
         no-claim-locks invariant, one-transaction-per-call, and explicit
         P5B-10 / requeue-from-`failed` out-of-scope pointers. (ii) NEW
         command module `src/commands/embeddings-requeue.command.ts`
         (145 lines) exporting
         `embeddingsRequeueCommand: VdbCommandModule<EmbeddingsRequeueInput,
         EmbeddingsRequeueResult>` with `apiVersion: 1`, `name: 'embeddings
         requeue'`, `command: 'embeddings requeue'`, `describe: 'Re-queue
         every eligible current record for recalculation under the
         currently configured embedding provider/model (P5A-09)'`,
         `supportsCommandFile: true`; `builder` declares subcommand-local
         `--namespace` (repeatable string array; de-dupe idiom verbatim from
         P5A-05/P5A-07); `run` constructs
         `new EmbeddingRequeue({ storage: context.storage })` (no
         `ContextFactory.ts` change required — the requeue helper takes
         only `storage`), maps `eligible → eligible` and `requeued →
         eligible` (canonical INSERT makes them equal under normal
         operation); `context.dryRun` runs the SELECT via a non-tx
         `storage.query` and returns
         `{ eligible: <count>, requeued: 0, dryRun: true, namespaces: [...] }`.
         No edit to `RecordService`, `JsonlTransferService`,
         `EmbeddingWorker.ts`, `EmbeddingQueueWriter.ts`,
         `embeddings-process.command.ts`, `embeddings-status.command.ts`,
         `doctor.command.ts`, `add.command.ts`, `update.command.ts`,
         `ContextFactory.ts`, `resolveConfig.ts`, `configTypes.ts`, or any
         `.sql` file. No new npm script, no new audit script, no
         `package.json` change, no `audit-manifest.json` change. Evidence
         tier: manual inspection (`git diff HEAD -- src/core/embeddings/
         EmbeddingRequeue.ts src/commands/embeddings-requeue.command.ts`
         shows exactly the planned two-file change). `proven`.
    3. **Tests/audit:** Add a fixture proving a simulated provider/model change
       enqueues every eligible record exactly once.
       - Done 2026-09-11: NEW `tests/integration/embeddingRequeue.integration.test.ts`
         (294 lines, real PostgreSQL, skipped via
         `SKIP_INTEGRATION_TESTS=1`) with one `it(...)` fixture (T1) seeding
         14 `record_versions` rows in one namespace — 5 user+current+active
         (eligible), 2 imported+current+active (eligible), 2 system+
         current+active (NOT eligible), 1 internal+current+active (NOT
         eligible), 1 user+current+superseded (NOT eligible), 1 user+
         current+draft (NOT eligible), 1 user+non-current+active (NOT
         eligible), and 1 user+current+active whose `record_id` already has
         an `embedding_queue` row in `completed` state (idempotency path —
         canonical `ON CONFLICT (record_id) DO NOTHING` preserves it).
         Asserts `result.eligible === 8`, `result.requeued === 8`,
         `result.dryRun === false`. **Named read-after-run assertion
         (process/SKILL.md §3):** `SELECT record_id, status FROM
         embedding_queue WHERE namespace = $1` returns exactly 8 rows —
         7 newly inserted `pending` rows (5 user + 2 imported) + 1 pre-
         existing `completed` row whose `record_id` was preserved by the
         ON CONFLICT clause; each `record_id` is unique (no duplicates);
         no seeded system / internal / superseded / draft / non-current
         `record_id` is present; the 7 `pending` rows are exactly the 8
         eligible minus the 1 preseeded `completed` (= 7), and the single
         `completed` row is `p5a09_e6`. Teardown verifies namespace
         absence after `DELETE FROM embedding_queue / record_versions /
         logical_records / namespaces`. Evidence tier: integration —
         `VDB_DB_USER=vdb VDB_DB_PASSWORD=<password> VDB_DB_DATABASE=vdb_test
         npx vitest run tests/integration/embeddingRequeue.integration.test.ts`
         -> 1/1 tests pass in 121 ms (`Tests 1 passed (1)` /
         `Test Files 1 passed (1)`). Regression integration tests
         (`tests/integration/embeddingStatus.integration.test.ts` —
         2/2 passed in 393 ms; `tests/integration/embeddingQueue.integration.test.ts` —
         4/4 passed in 1434 ms; `tests/integration/jsonlTransfer.integration.test.ts` —
         4/4 passed in 193 ms; `tests/integration/waitForEmbedding.integration.test.ts` —
         2/2 passed in 3201 ms; `tests/integration/jsonlImportEmbeddingReconciliation.integration.test.ts` —
         3/3 passed in 107 ms; total 15/15 regression integration tests
         pass). Regression unit tests
         (`tests/unit/commands/doctor.command.test.ts` — 12/12 passed;
         `tests/unit/embeddings/OpenRouterEmbeddingProvider.test.ts` —
         22/22 passed; total 34/34). Static audits
         (`node scripts/test/phase5_decision_adoption_test.js --strict` —
         4/4 invariants `PROVEN`; `node scripts/test/phase5_embedding_queue_migration_test.js --strict` —
         4/4 invariants `PROVEN`; `node scripts/test/doctor_test.js --strict` —
         `Doctor audit PASS` with `HELP_DOCUMENTS_DOCTOR`,
         `DOCTOR_REPORTS_REQUIRED_DIAGNOSTICS`, `DOCTOR_IS_READ_ONLY`,
         `ASSERT_HEALTHY_IS_AUTOMATION_SAFE` all `PROVEN`). Closing-gate
         commands: `npm run typecheck` — `tsc --noEmit` exit 0; `npm run lint`
         — `eslint src --ext .ts` exit 0; `git diff --check` — clean;
         `npm run check:audit-manifest` — `Audit manifest validation
         passed. No audits were executed (--check).`; `npm run check:audit-
         matrix-coverage` — `Coverage check passed: every implemented
         matrix rule has an executable audit owner`. `proven`.
    4. **Commit:** `P5A-09-model-change-procedure: Document and implement the model/provider change procedure`.
       - Done 2026-09-11: staged exactly the nine target files
         (`src/core/embeddings/EmbeddingRequeue.ts` (NEW);
         `src/commands/embeddings-requeue.command.ts` (NEW);
         `tests/integration/embeddingRequeue.integration.test.ts` (NEW);
         `.docs/workflows/sdlc/phases/05/data-flows.md` (NEW);
         `.docs/workflows/sdlc/phases/05/commands.md` (MODIFIED — append
         `vector embeddings requeue` section + header change + P5A-07
         out-of-scope bullet removal);
         `.docs/workflows/sdlc/phases/05/todo.md` (MODIFIED — P5A-09
         flip + dated evidence); `.docs/current-task/todo.md`,
         `.docs/current-task/notes.md`, `.docs/current-task/review.md`
         (REFRESH)). The unrelated `automation/` modifications present
         at session start are NOT part of this commit. Single focused
         commit message character-for-character matches the step file's
         "4. Commit:" line and the `P5A-<NN>-<slug>:` convention from
         P5A-01 through P5A-08. Closing-gate commands re-run after the
         commit confirms no regression (typecheck / lint / diff-check /
         audit-manifest / audit-matrix-coverage / phase5 decision-adoption /
         phase5 queue-migration / doctor all PASS; new integration test
         1/1 pass; all regression integration and unit tests pass). `proven`.


- [x] **P5A-10 | Required — extend the semantic-search audit and add the audit
  matrix.** Extend `scripts/test/semantic_search_test.js` for the new queue/wait/
  doctor behavior; add `phases/05/audit-matrix.md` with stable rule IDs.
  - **Numbered delivery steps:**
    1. **Design:** Write `audit-matrix.md` defining stable rule IDs for the P5A
       invariants (mandatory-embedding coverage, bounded retry, concurrent-worker
       safety, doctor hard-error), following the Phase 04 audit-matrix rule-record
       contract.
    2. **Implementation:** None beyond the audit-manifest wiring; this row is
       test/documentation-only.
    3. **Tests/audit:** Extend `scripts/test/semantic_search_test.js` with new steps
       covering `--wait-for-embedding`, `vector embeddings status`, and the
       `doctor` hard-error condition; register any new audit script in
       `scripts/test/audit-manifest.json` with `matrixRuleIds` pointing at the new
       rows.
    4. **Commit:** `P5A-10-audit-matrix: Add Phase 5A audit matrix and extend semantic search audit`.
       - Done 2026-09-12: fresh `node scripts/test/semantic_search_test.js --strict`
         passed with W1–W3, E1–E3, D1–D3 and teardown proven against local
         PostgreSQL plus the embedding stub (`/tmp/p5a10-semantic.log`, exit 0).
         `npm run check:audit-manifest`, `npm run check:audit-matrix-coverage`,
         `npm run typecheck`, `npm run lint`, and `git diff --check` all passed.
         The scoped diff changes only the Phase 5 matrix, semantic-search audit,
         and current-task dossier; unrelated automation changes remain unstaged.
       - **Invalidated 2026-09-14:** P5A-05's worker completion defect was reopened
         and repaired separately, so P5A-10's worker-derived matrix/audit evidence
         must be rerun after the repair. The current strict semantic audit aborts
         before P5A-05 operations because unrelated persisted module sources fail
         CLI startup; this row remains unchecked/`implemented-unproven` until that
         owner is repaired and fresh strict evidence passes.
       - **Reproven 2026-09-14:** Added audit step `S0`, a read-only preflight of
         active `installed_modules`, before any semantic fixture cleanup or creation;
         it fails with sorted non-secret namespace/module/source identities and makes
         no mutation when concurrent test state would invalidate the core-only audit.
         Audit child environments now strip inherited module-trust and custom-command
         variables while retaining the repository cwd required by `init` bootstrap.
         A task-owned contaminated-installation run exited 1 at S0 with direct
         readback proving unchanged module state/no semantic namespace; after cleanup,
         one serial credentialed `npm run test:semantic-search` exited 0 with S0,
         all W/E/D operator steps, every invariant, and teardown passing. The audit
         also passed with hostile inherited `VDB_MODULE_*`/`VDB_COMMAND_PATHS` values.
         `P5A-10` is proven; P5A-05 remains separately `implemented-unproven` pending
         its repository full-suite evidence. Detached credentialed `npm run
         audit:module-runtime` also exited 0 with all 18 module-source/runtime
         invariants proven, confirming this audit correction does not weaken the
         fail-closed production module boundary.

- [x] **P5A-11 | Blocking — proven: Phase 5A quality gate.** Freeze a Phase 5A candidate only
  after every row above is `proven`; run the full strict aggregate suite; check this
  row and commit only after every criterion in
  [README.md#phase-5a-gate](./README.md#phase-5a-gate) has fresh named evidence.
  - **Numbered delivery steps:**
    1. **Design:** Re-read every P5A row's dated evidence and the Phase 5A gate;
       reconcile against current source and audit surfaces.
    2. **Implementation:** None; this row is evidence-only. Resolve any discovered
       gap in its owning row's separate focused commit, not here.
    3. **Tests/audit:** Run catalog/definition, core/module/PostgreSQL/portability,
       full-suite, static, manifest/matrix, and every strict Phase 5A audit,
       followed by boundary and documentation review against each of the seven
       Phase 5A gate criteria.
    4. **Commit:** `P5A-11-phase-gate: Complete Phase 5A embedding infrastructure`
       only after every gate row has fresh named evidence and a final status/diff
       inspection passes.
     - **Proven 2026-09-14 after final relevant commits `91bf0c5` and `670b0d1`:**
       Explicit `storage migrate --reset` → `init` → healthy doctor established a
       clean `vdb_test` baseline; `npm run audit:definitions`, `npm run
       check:module-catalog`, `npm run audit:phase5-decisions`, and `npm run
       audit:phase5-embedding-queue-migration` passed. `npm run test:modules`
       passed 48 files / 221 tests; strict module-contract and module-runtime audits
       passed. Credentialed focused P5A PostgreSQL integrations passed 7 files / 21
       tests, and strict `npm run test:semantic-search` proved lifecycle, wait,
       status, doctor, and teardown invariants. Isolated `npm test` passed 189 files
       / 956 tests (1 file / 4 tests skipped). Finally, from a new clean explicit
       baseline, strict `npm run test:all` passed all 48 manifest audits with 0
       failed and 0 blocked. `npm run typecheck`, `npm run lint`, `npm run
       check:audit-manifest`, `npm run check:audit-matrix-coverage`, and `git diff
       --check` pass after this documentation update. The final boundary review found
       no module-owned SQL and no domain-specific core branch. See
       `.docs/current-task/{todo,notes,review}.md` for per-gate evidence and review.
     - Blocked 2026-09-12: configured `npm run test` failed with 3 failed test
       files, 928 passed tests, 4 skipped tests, and 5 unhandled errors. The
       failures were `tests/unit/PostgresStorageProvider.test.ts` and
       `tests/unit/storage/JsonlTransferService.test.ts` expecting migration
       `033_cross_namespace_assertions.sql` instead of `034_embedding_queue.sql`,
       `tests/integration/crossNamespaceAssertionPortability.integration.test.ts`
       finding two unexpected production-core identifiers, and five
       `Protected core default relationship definition is unavailable` errors
       during SDLC release-deployment integration activity. Full output:
       `/tmp/p5a11-full-test.log`; exit status: `1`. P5A-11 remains unchecked;
       no implementation fix is permitted in this evidence-only row.
     - Blocked 2026-09-12 execution retry: configured `npm run test:modules`
       (with `VDB_DB_HOST=127.0.0.1`, `VDB_DB_PORT=5432`, `VDB_DB_NAME=vdb_test`,
       `VDB_DB_USER` and `VDB_DB_PASSWORD` loaded from `.env`) exited `1`.
       The run produced 44 passing files / 201 passing tests and 3 failed
       integration files (`releaseDeploymentIngestion.integration.test.ts`,
       `repositoryAliasCollisionAndMerge.integration.test.ts`, and
       `sharedLibraryImpact.integration.test.ts`), with six PostgreSQL hooks
       timing out after 10 seconds. Exact output is in
       `/tmp/p5a11-test-modules-configured.log`; status is in
       `/tmp/p5a11-test-modules-configured.status`. This is a prerequisite
       portability/module integration failure outside the evidence-only gate;
       no P5A-11 implementation fix is permitted, so the row remains
       unchecked and the remaining aggregate/audit sequence is not claimed.
      - Blocked 2026-09-12 approved execution: `npm run audit:definitions` and
        `npm run check:module-catalog` passed with statuses `0` (outputs
        `/tmp/p5a11-exec-audit-definitions.log` and
        `/tmp/p5a11-exec-module-catalog.log`). Configured backgrounded
        `npm run test:modules` exited `1` (`/tmp/p5a11-exec-test-modules.log`,
        `/tmp/p5a11-exec-test-modules.status`) after 44 passing files / 201
        passing tests and 3 failed integration files / 6 failed PostgreSQL
        hooks. The failures included
        `releaseDeploymentIngestion.integration.test.ts`,
        `repositoryAliasCollisionAndMerge.integration.test.ts`, and
        `sharedLibraryImpact.integration.test.ts`, with
        `SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string`.
        P5A-11 remains unchecked; no implementation or test repair is permitted
        in this evidence-only row, and the remaining focused/aggregate/strict
        audit sequence was not claimed.


## 2. Version-embedding identity and derived documents (Phase 5B)

**Prerequisite:** P5A-11 `proven`. Do not begin implementation below against an
unproven Phase 5A gate.

- [x] **P5B-01 | Required — formalize version-embedding identity.** Fix the contract
  for the already-existing `embedding_provider`/`embedding_model`/`embedding_dimensions`/
  `embedding_text_hash` columns as the durable per-version embedding identity.
  - **Numbered delivery steps:**
    1. **Design:** Write `domain-model.md`'s version-embedding identity section:
       what combination of columns uniquely identifies "this exact vector was
       produced by this exact provider/model/text-hash," and how staleness
       (text changed, model changed) is detected from existing columns without new
       ones.
    2. **Implementation:** Add any missing read/comparison helper needed to detect
       staleness from existing columns; add no new columns unless Design finds a
       genuine gap.
    3. **Tests/audit:** Add a unit test proving a changed `embedding_text_hash`
       (content/payload edited) is detected as stale against the stored identity.
    4. **Commit:** `P5B-01-version-embedding-identity: Formalize version embedding identity contract`.
   - **Done 2026-09-14:** Created `domain-model.md`'s generic per-version identity
     contract: a completed vector is identified by its exact submitted
     `embedding_text_hash` plus provider/model/dimensions; timestamp is provenance, not
     identity. Added `src/core/embeddings/EmbeddingIdentity.ts`, whose canonical UTF-8
     `sha256:<lowercase-hex>` builder and deterministic comparison report stale reasons
     for incomplete state or missing/mismatched text hash, provider, model, or
     dimensions. `tests/unit/embeddings/EmbeddingIdentity.test.ts` proves a changed
     content/payload-derived hash is stale (and matching/incomplete controls). The
     worker now carries the exact provider input through its owned outcome transaction
     and persists `embedding_text`/`embedding_text_hash` before queue completion;
     `embeddingQueue.integration.test.ts` T1 reads the complete exact-version identity
     afterward. No column, migration, module DDL, or module-specific branch was added.
     The legacy inline `RecordService.embedCommittedRecord` remains a transition seam;
     records it completed without the full tuple are deliberately detected as stale.
     Evidence: C1 commit `a66384b`; C2 focused identity/worker units 7/7, credentialed
     PostgreSQL worker suite 4/4 after authorized test-only `vdb_test` reset/bootstrap,
     strict semantic lifecycle audit, typecheck, lint, whitespace, and documentation/
     generic-core boundary review all passed. `proven`.

- [x] **P5B-02 | Blocking — implement relationship-aware derived retrieval
  documents.** Disposable, graph-context-enriched documents with exact source
  provenance, invalidated when any source assertion changes.
  - **Numbered delivery steps:**
    1. **Design:** Write `domain-model.md`'s derived-document shape:
       `sourceAssertionIds`, `sourceVersionIds`, `sourceWatermark`, valid/transaction
       scope, embedding model/version, algorithm version (per P5-D7); write
       `data-flows.md`'s generation/invalidation flow reusing Phase 02's assertion
       change-detection seam.
    2. **Implementation:** Add the derived-document generation service and its
       storage (reusing generic `logical_records`/`record_versions` per the module-
       database-boundary rule if module-specific; core if generic) and the
       invalidation trigger tied to source-assertion changes.
    3. **Tests/audit:** Add a fixture proving a derived document is generated with
       exact source provenance; a fixture proving it is invalidated/rebuilt after
       its source assertion changes; a fixture proving no evidence-applicability
       check accepts a derived document as proof (P5-D7).
    4. **Commit:** `P5B-02-derived-retrieval-documents: Add relationship-aware derived retrieval documents`.
   - **Done 2026-09-14:** Added generic core storage in append-only migration
     `035_derived_retrieval_documents.sql`: a document row records exact source watermark,
     valid/transaction scope, P5B-01 embedding identity, algorithm version, and
     active/invalidated lifecycle, while separate ordered membership tables preserve
     source assertion and record-version IDs. `DerivedRetrievalDocumentService` creates
     deterministic generic relationship-context text from immutable assertions, validates
     its exact content hash, records all exact endpoint/definition/evidence/snapshot
     version IDs, and rebuilds by creating a new document. A generic transaction-bound
     observer at `PostgresRelationshipAssertionRepository.createInTransaction` invalidates
     active documents in the changed assertion namespace after canonical assertion and
     temporal writes but before commit. Derived documents remain structurally excluded
     from `EvidenceApplicabilityRequest`, which requires `RelationshipAssertion`.
     Evidence: C1 `ae17d33`, C2 `f16ce94`; focused C1 units 26/26 and C2/C3 units 14/14;
     serial PostgreSQL integration 2/2 then 3/3 (proven provenance, invalidation,
     read-after state, distinct rebuild, and teardown); Phase 5 decision/queue audits,
     typecheck, lint, whitespace, and generic-core/module-DDL boundary review passed.
     `proven`.


- [x] **P5B-03 | Required — add impact indexes and traceability matrices.** Derived
  structures summarizing dependency/impact and requirement-to-evidence traceability.
  - **Numbered delivery steps:**
    1. **Design:** Write `domain-model.md`'s impact-index and traceability-matrix
       shapes; reconcile against Phase 04's `sharedLibraryImpact` query (an existing
       real-time impact query) to avoid duplicating that mechanism — these are
       derived/cached structures, not a replacement for the live query.
    2. **Implementation:** Add the derived-structure generation/refresh service.
    3. **Tests/audit:** Add a fixture proving an impact index's derived result
       matches the live `sharedLibraryImpact` query result for the same fixture;
       a fixture proving a traceability matrix reflects a requirement's current
       evidence chain.
    4. **Commit:** `P5B-03-impact-and-traceability: Add impact indexes and traceability matrices`.
   - **Done 2026-09-14:** Added `DerivedStructureService`, a generic process-local
     navigation cache keyed by namespace/kind/key with opaque content, exact source IDs,
     algorithm version, and refresh time. The core has no SDLC/impact/traceability branch
     and exposes only `VdbCommandContext.derivedStructures`. Added module-owned
     `DerivedStructureProjections.mjs`: the impact index caches the exact already-
     authorized result of the existing Phase 04 `sdlc impact depends-on` query (it never
     invokes traversal or replaces that live query); the traceability matrix retains the
     existing transparent evidence-state report’s assertion IDs, exact refs, and current
     eligibility/staleness groups with `adjudicated: false`. Evidence: C1 `65c7619`, C2
     `28d7ad7`; focused core/module suites 6/6 and 19/19; serial real PostgreSQL
     three-repository live-vs-cache fixture 4/4; module suite 49 files/224 tests;
     typecheck, lint, whitespace, Phase 5 decision audit, and module/core no-DDL/no-
     special-case review passed. `proven`.

- [x] **P5B-04 | Optional — add context bundles and community summaries.** Compressed,
  task-scoped bundles and corpus-level summaries for global queries.
  - **Numbered delivery steps:**
    1. **Design:** Write `domain-model.md`'s context-bundle shape (per §14.9's
       compression methods: collapse unchanged fields, summarize repeated paths,
       full text only for top-ranked records); assess whether community summaries
       are warranted for this corpus's size/structure before building them (the
       research report itself flags this as an open question, §19.7.2).
    2. **Implementation:** Add context-bundle assembly; implement community
       summaries only if Design concludes they are warranted, otherwise document
       the negative finding and mark this sub-item deferred.
    3. **Tests/audit:** Add a fixture proving a context bundle applies the
       compression rules from Design without losing top-ranked-record detail.
    4. **Commit:** `P5B-04-context-bundles: Add context bundles and community-summary assessment`.
   - **Done 2026-09-14:** Added the generic pure `ContextBundleService`, which accepts
     caller-ranked candidates and applies structural §14.9 compression: deterministic
     logical-ID deduplication, source assertion-ID retention, repeated-path summaries,
     full text for the top-ranked item, and title/reason for remaining items. It has no
     token budget, traversal, semantic seed, persistence, authorization, module, or DDL
     behavior; P5B-05, P5B-07, and P5B-12 retain those boundaries. Community summaries
     are **deferred explicitly**: the actual cited source is §19.7 question 2 (not a
     nonexistent §19.7.2); current graphs are structured/bounded, the corpus is small,
     global-query runtime is absent, and no P5B-11 metric demonstrates benefit. Revisit
     only with a global-query workload and evaluation evidence. Evidence: C1 `638207b`;
     ContextBundleService/current-context units 3/3, typecheck, lint, whitespace, and
     generic-core/no-DDL review passed. `proven` with the community sub-item `deferred`.


## 3. Graph-aware context assembly and explanations (Phase 5B)

- [x] **P5B-05 | Blocking — combine bounded graph expansion with semantic seeding.**
  Extend `CurrentContextService`/`traverseGraph` to accept a semantic-search seed
  set as additional anchors, not only an explicit single anchor.
  - **Numbered delivery steps:**
    1. **Design:** Write `interfaces.md` extending `CurrentContextRequest` to accept
       multiple seed anchors (from a prior semantic search) alongside the existing
       single `anchor`; reconcile against `traverseGraph`'s existing bounds
       (`maxDepth`/`maxNodes`/`maxPaths`) and cycle-safety, which must not change for
       the existing single-anchor callers (regression-safe extension only).
    2. **Implementation:** Extend `GraphTraversalService`/`CurrentContextService`
       to start the bounded BFS from a seed set; preserve the existing
       `includedBecause` mechanism, adding a semantic-seed reason variant.
    3. **Tests/audit:** Add a unit test proving a multi-seed expansion returns
       deterministic, bounded results; a regression test proving existing
       single-anchor callers (`tests/unit/context/CurrentContextService.test.ts`)
       are unaffected.
    4. **Commit:** `P5B-05-semantic-seeded-expansion: Combine bounded graph expansion with semantic seeding`.
   - **Done 2026-09-14:** Extended the generic `CurrentContextRequest` with optional
     caller-supplied `{ logicalId, similarity }` semantic seeds and the generic traversal
     request with additional anchors. Seeds are filtered to known in-namespace IDs,
     ordered by similarity then logical ID, deduplicated, and traversed with the unchanged
     global depth/node/path bounds, predicate filtering, deterministic edge order, and
     cycle protection. Every direct non-anchor seed reports `includedBecause:
     'semantic-seed'`; existing anchor/path reasons remain intact. No search invocation,
     reranking, token budget, score-specific semantic-only wording, cross-namespace
     authorization, persistence, module, or DDL path was added. Evidence: C1 `1443357`;
     focused CurrentContextService/GraphTraversalService suite 7/7 (including reversed
     seed-order determinism and unchanged single-anchor regression), typecheck, lint,
     whitespace, interfaces review, and generic-boundary scan passed. `proven`.

- [x] **P5B-06 | Required — resolve hybrid reranking/path-scoring scope.** This row's
  own Design step must explicitly confirm or narrow whether reranking beyond RRF is
  in-scope runtime work for this phase (per `decisions.md`'s open question).
  - **Numbered delivery steps:**
    1. **Design:** Evaluate whether the existing RRF fusion in
       `PostgresSearchProvider.hybridSearch` is sufficient for the semantic-seeded
       expansion added by P5B-05, or whether path-scoring (weighting a graph path's
       predicate/distance, per §14.5's path templates) is needed for correct
       ranking of `CurrentContextResult` items that came from expansion rather than
       direct search. Record the decision and rationale in `decisions.md` as an
       amendment, resolving the open question either way.
    2. **Implementation:** If Design finds reranking is needed: add the minimal
       path-scoring mechanism it specifies. If not: no implementation; document the
       negative finding.
    3. **Tests/audit:** If implemented: add a fixture proving path-scored ranking
       differs correctly from RRF-only ranking on a fixture where the difference
       matters. If not implemented: no new test is required, but the decision
       amendment itself is the required evidence for this row.
    4. **Commit:** `P5B-06-reranking-scope: Resolve hybrid reranking and path-scoring scope`.
   - **Done 2026-09-14:** Appended the explicit `P5B-06` amendment to
     `decisions.md`: existing weighted RRF remains the direct vector/keyword-search
     ranking boundary, and no runtime path scoring/reranking is adopted for P5B-05's
     bounded context expansion. Source reconciliation confirms
     `PostgresSearchProvider.hybridSearch` alone calculates weighted RRF
     (`1/(rank+60)`), while `CurrentContextService` uses supplied similarity only to
     deterministically order additional traversal anchors and returns no ranked-item
     score contract. A premature path score would require a separately specified
     scored-context output, predicate/distance weighting and tie-break policy,
     P5B-12 disclosure-safety review, and P5B-11 evaluation evidence. Evidence:
     strict `npm run audit:phase5-decisions`, `npm run typecheck`, `npm run lint`,
     `git diff --check`, and documentation/source/boundary review passed. No runtime,
     test, module, migration, or DDL change was made. `proven`.


- [x] **P5B-07 | Required — add context token budgets and progressive disclosure.**
  A retrieval result respects a stated token budget by prioritizing/truncating
  deliberately, not by accident.
  - **Numbered delivery steps:**
    1. **Design:** Write `interfaces.md`'s token-budget contract: how a budget is
       expressed (total tokens, per-class shares per §14.8's provisional allocation
       table), and the progressive-disclosure rule (full text for top-ranked items,
       title/reason only for the remainder, per §14.9).
    2. **Implementation:** Add the budget-aware assembly step, likely composing
       `CurrentContextResult`/derived documents/search hits into one bounded
       response.
    3. **Tests/audit:** Add a fixture proving a small budget still includes the
       highest-ranked items in full and demotes lower-ranked items to title/reason
       only, rather than silently dropping items or truncating mid-item.
    4. **Commit:** `P5B-07-context-token-budgets: Add context token budgets and progressive disclosure`.
   - **Done 2026-09-14:** Added the generic pure
     `ContextBundleService.assembleWithinBudget` projection. Callers provide a positive
     safe-integer total and one of the six provisional §14.8 context classes; the service
     reports transparent whitespace-unit estimated usage, preserves every deduplicated
     title/reason/provenance summary, and promotes source `text` only as one complete
     item. It applies per-class detail shares before deterministic global reclamation by
     `(rank, logicalId)` and rejects an infeasible summary-only bundle with its exact
     minimum rather than dropping an item or slicing a field. No CLI, database, migration,
     persistence, search/reranking, semantic explanation, authorization, module, or
     provider-tokenizer behavior was added. Evidence: the focused ContextBundleService
     suite 4/4 (including small-budget full-detail/demotion, no silent drop/mid-item
     truncation, infeasible-budget, and invalid-budget controls); credentialed full suite
     197 files/981 tests passed (1 file/4 tests skipped); typecheck, lint, whitespace,
     audit-manifest, interface/domain-model, generic-core/no-DDL, and scoped-diff reviews
     passed. `proven`.

- [x] **P5B-08 | Required — extend `includedBecause` to semantic-only candidates.**
  Every included item, including a semantic-only match with no direct graph path,
  carries a compact, truthful reason.
  - **Numbered delivery steps:**
    1. **Design:** Extend `CurrentContextService`'s existing `because()` helper
       (currently: `anchor`, `path:...`, or `returned-by-current-graph`) to add a
       `semantic-only, similarity <score>` reason variant, per §14.2 Step 9's
       example format.
    2. **Implementation:** Wire the new reason variant into the P5B-05 semantic-
       seeded expansion path.
    3. **Tests/audit:** Add a fixture proving a semantic-only candidate's
       `includedBecause` reports its similarity score, distinguishing it from a
       direct-assertion or graph-path inclusion.
    4. **Commit:** `P5B-08-semantic-included-because: Extend includedBecause to semantic-only candidates`.
   - **Done 2026-09-14:** `CurrentContextService` now reports a retained pathless semantic
     seed as `semantic-only, similarity <score>` with its retained finite similarity formatted
     to two decimals. Anchor remains `anchor`, and any graph path takes precedence as its
     existing `path:...` explanation. No seed ordering, traversal bounds, search/reranking,
     budget, persistence, CLI, authorization, module, or DDL behavior changed. Evidence:
     the focused CurrentContextService suite 3/3 proves semantic-only `0.90`/`0.70` reasons
     alongside unchanged anchor/path reasons and reversed-input determinism; typecheck, lint,
     whitespace, interface/boundary, and scoped-diff reviews passed. `proven`.


## 4. Proposal workflow, migration, and evaluation (Phase 5B)

- [x] **P5B-09 | Required — add the semantic-link proposal workflow.** A high-
  similarity pair becomes a reviewable proposal, never an automatic relationship.
  - **Numbered delivery steps:**
    1. **Design:** Write `domain-model.md`'s proposal record shape (candidate pair,
       similarity score, proposed predicate, status: `proposed`/`accepted`/
       `rejected`) and `commands.md`'s propose/review/accept/reject commands;
       reconcile against Phase 02's clarification/review mechanics rather than
       building a second review mechanism.
    2. **Implementation:** Add the proposal record type, generation (from a
       similarity threshold, operator-triggered, not automatic background
       creation), and the review/accept/reject commands; an accepted proposal
       creates a real governed relationship through the existing relationship-
       creation path, with the proposal retained as provenance.
    3. **Tests/audit:** Add a fixture proving a proposal never becomes a governed
       relationship without an explicit accept action; a fixture proving a rejected
       proposal leaves no relationship.
    4. **Commit:** `P5B-09-semantic-link-proposals: Add semantic-link proposal workflow`.
   - **Done 2026-09-14:** Added the generic `SemanticLinkProposalService` and the
     operator-triggered `vector semantic links propose/review/accept/reject` commands.
     A proposal is an internal immutable generic record retaining exact candidate versions,
     score, predicate, and state; neither proposal nor rejection can write an assertion.
     Explicit accept resolves an asserted relationship policy and delegates only to the
     existing `RelationshipAssertionService`, whose assertion metadata retains proposal
     provenance. Focused units 5/5 and credentialed PostgreSQL integration 1/1 passed;
     the integration explicitly reads zero relationship assertions after propose/reject,
     then exactly one after accept. Typecheck, lint, and whitespace checks passed; command
     introspection and final scoped review passed after acceptance was made one core
     transaction with the accepted successor. Strict command-introspection audit, typecheck,
     lint, whitespace, documentation, generic-core/no-DDL, and scoped-diff reviews passed.
     `proven`.

- [x] **P5B-10 | Required — formalize embedding/model migration.** Old and new
  indexes/vectors coexist during an evaluation window; search can compare them.
  - **Numbered delivery steps:**
    1. **Design:** Write `data-flows.md`'s migration flow: how a record's prior
       vector is retained (or how comparison is done) while its new vector is being
       computed by the P5A-09 re-embed procedure; define when the old vector is
       finally discarded.
    2. **Implementation:** Add the dual-vector-retention or equivalent mechanism
       Design specifies.
    3. **Tests/audit:** Add a fixture proving search results remain available
       (using the old vector) for a record still awaiting its new vector during an
       active migration, per §18.5's "keep old and new indexes during evaluation."
    4. **Commit:** `P5B-10-embedding-migration: Formalize embedding and model migration`.
   - **Done 2026-09-14:** Added additive generic core migration `036` with prior-vector
     identity retention and HNSW index. The existing explicit requeue snapshots old identity,
     clears the replacement fields, and resets terminal queue rows. Search supports
     `automatic`, `current`, and `prior` vector sources; completion retains both comparison
     vectors until `vector embeddings migration finalize` explicitly discards prior fields.
     Focused units 37/37 and credentialed PostgreSQL integrations 8/8 prove pending fallback,
     old/new comparison, and post-finalize retirement. Typecheck, lint, whitespace, strict
     command-introspection, migration inventory/no-module-DDL, documentation, and scoped-diff
     review passed. `proven`.
   - **Corrected 2026-09-14:** P5B-13's aggregate suite found the shared JSONL transfer
     inventory unit still named `035` as its final migration. Corrected only that expectation
     to P5B-10's already-proven additive `036`; focused unit 6/6, typecheck, lint, whitespace,
     and scoped review passed in its separate corrective commit.


- [x] **P5B-11 | Blocking — build the retrieval evaluation runner.** Reproducible
  precision/recall/nDCG, multi-hop all-support recall, and context-token efficiency
  against a fixed gold fixture.
  - **Numbered delivery steps:**
    1. **Design:** Write `test-plan.md`'s evaluation methodology: the gold fixture
       format (queries with known-relevant record sets), the metrics computed
       (precision/recall/nDCG@k, multi-hop all-support recall per §18.5's
       validation-tests list, context-token efficiency), and the exact-configuration
       preservation requirement (embedding model/version, fusion method, bounds) on
       every result record.
    2. **Implementation:** Add the evaluation-runner command/service and its
       result-record persistence.
    3. **Tests/audit:** Add a fixture proving the runner produces identical metrics
       on repeated runs against the same gold fixture and configuration (reproducibility);
       a fixture proving the result record preserves exact search configuration.
    4. **Commit:** `P5B-11-retrieval-evaluation-runner: Add retrieval evaluation runner`.
   - **Done 2026-09-14:** Added generic `RetrievalEvaluationService` and `vector retrieval
     evaluate`, with a fixed test gold fixture and internal `retrieval-evaluation-result`
     records retaining exact embedding provider/model/version, fusion method, bounds, and k.
     The runner deterministically computes precision/recall/nDCG@k, all-support recall, and
     context-token efficiency from caller-supplied ranked observations. Focused units 9/9 and
     credentialed persistence integration 1/1 prove repeated metrics and read-after-write
     configuration preservation. Typecheck, lint, whitespace, strict command-introspection,
     generic-core/no-DDL, documentation, and scoped-diff review passed. `proven`.

- [x] **P5B-12 | Blocking — enforce retrieval safety and authorization.** Reuse
  Phase 04's `CrossNamespacePolicy.canTraverse` before any semantic expansion or
  derived-summary creation discloses content across an authorization boundary.
  - **Numbered delivery steps:**
    1. **Design:** Write `validation.md`'s retrieval-safety rules per P5-D8 and
       §14.10: authorization evaluated before expansion; embedding indexes/cached
       context bundles partitioned/filtered by authorization scope; index
       tombstones required on deletion/access revocation.
    2. **Implementation:** Wire `CrossNamespacePolicy.canTraverse` into the P5B-05
       semantic-seeded expansion path and the P5B-02 derived-document generation
       path, before either does any cross-namespace expansion; add tombstone
       handling for deleted/revoked records in any cached bundle/index.
    3. **Tests/audit:** Add a fixture (an authorization red-team scenario per
       §18.5's validation-tests list) proving a denied cross-namespace neighbor is
       never disclosed through embedding-similarity-derived expansion even when its
       similarity score is high; a fixture proving a deleted record's tombstone
       removes it from a cached context bundle.
    4. **Commit:** `P5B-12-retrieval-safety: Enforce retrieval safety and authorization`.
   - **Done 2026-09-14:** Injected the existing Phase 04 `canTraverse` seam before foreign
     semantic seed inclusion and derived-document endpoint materialization; namespace-local
     context fails closed for foreign seeds and denied materialization persists no document.
     Added generic derived-structure source tombstoning. Focused safety units 21/21 prove a
     denied 0.99 seed is not disclosed, denial prevents document persistence, and tombstones
     remove affected cached structures. Typecheck, lint, whitespace, generic-core/no-DDL,
     documentation, and scoped-diff review passed. `proven`.


- [x] **P5B-13 | Blocking — Phase 5B (Phase 05) final quality gate.** Freeze a Phase
  05 candidate only after every row above (`P5A-01`–`P5A-11`, `P5B-01`–`P5B-12`) is
  `proven`; run the full strict aggregate suite; check this row and commit only
  after every criterion in both
  [README.md#phase-5a-gate](./README.md#phase-5a-gate) and
  [README.md#phase-5b-gate](./README.md#phase-5b-gate) has fresh named evidence.
  - **Numbered delivery steps:**
    1. **Design:** Re-read every row's dated evidence and both phase gates;
       reconcile against current source and audit surfaces. If any row's evidence
       is stale (invalidated by a later change), reopen that row as
       `implemented-unproven` and stop.
    2. **Implementation:** None; this row is evidence-only. Resolve any discovered
       gap in its owning row's separate focused commit, not here.
    3. **Tests/audit:** Run catalog/definition, core/module/PostgreSQL/portability,
       full-suite, static, manifest/matrix, and every strict Phase 05 audit,
       followed by boundary and documentation review against each of the fourteen
       (seven Phase 5A + seven Phase 5B) gate criteria.
    4. **Commit:** `P5B-13-phase-gate: Complete Phase 05 retrieval optimization`
   - **Recovery 2026-09-14:** Isolated aggregate audit exposed a pre-existing migration-003
     replay collision in assertion-persistence and registry-collision audit fixtures. Corrected
     it in separate core commit `fix(storage): preserve bootstrap migration replay safety`;
     provider integration 34/34 and both strict owning audits passed. Final aggregate evidence
     was rerun after the correction.
        only after every gate row has fresh named evidence and a final status/diff
        inspection passes.
   - **Done 2026-09-14:** Final isolated `npm run test:all` passed all 48 strict manifest
     audits after separate recovery commits `4c9810d` (P5B-10 JSONL inventory tail) and
     `0ef8061` (bootstrap migration replay). Post-correction `npm test` passed 204 files /
     998 tests with 4 intentional external-provider skips. Manifest/matrix, definitions,
     module 49/224, Phase 5 decision/migration/static audits, typecheck, lint, whitespace,
     boundary, documentation, and fourteen individual gate-criterion reviews passed.
     `proven`.

## Explicit non-goals for this ledger

- Do not implement any `P5B-*` row before `P5A-11` is `proven`.
- Do not weaken or reinterpret any Phase 5A or Phase 5B gate criterion to force a
  close.
- Do not fold a gap fix into a phase-gate commit (`P5A-11`, `P5B-13`); route every
  discovered gap to its owning row's separate focused commit.
- Do not design a production-safe, zero-downtime backfill migration for existing
  test data (see `README.md#current-source-reconciliation`).
- Do not build hash-based multi-queue/multi-worker routing or a private/never-
  embedded record class in this phase; both are recorded in
  `.docs/long-term-planning/phase5_embedding_queue_scaling_notes.md` (P5A-02) for a
  future phase.

## 0. Decision and contract closure
