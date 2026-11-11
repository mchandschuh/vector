# Vector — Decisions Log

A running, project-wide list of design and implementation decisions. Newest entries
at the bottom of each section. Each decision records context, the decision itself,
and rationale so future work stays consistent.

---

## D1 — Result envelope convention

- **Date:** 2026-07-08
- **Status:** Adopted
- **Context:** The deep research report used an `ok` boolean with command-specific
  fields hoisted to the top level of the JSON output (e.g. `{ "ok": true, "action": "lineage", "versions": [...] }`).
  Phase 1 introduced a standardized envelope in `src/core/output/envelopes.ts`.
- **Decision:** All command output uses the standardized envelope:
  - Success: `{ "success": true, "action": "<name>", "result": <payload> }`
  - Failure: `{ "success": false, "action": "<name>", "error": { "code", "message", "details?", "hint?" } }`
  - The report's `ok` field is superseded by `success`, and command-specific data is
    nested under `result` (never hoisted to the top level).
- **Rationale:** A single, stable envelope shape keeps JSON output predictable for
  agents and downstream tooling, and centralizes success/failure handling in the
  formatters.

---

## D2 — Command-file handling is generic (runner-level)

- **Date:** 2026-07-08
- **Status:** Adopted
- **Context:** The report describes command-file objects (`{ "command": "...", "args": {...} }`)
  for every command. An earlier assumption was that each command would opt in via a
  `supportsCommandFile` flag and implement its own file handling.
- **Decision:** Command-file objects are read from disk into the command request/args
  structure by the runner *before* the command is invoked. Individual commands receive
  already-parsed args and do not implement command-file handling themselves. Therefore
  all commands support command files uniformly.
- **Rationale:** Centralizing file ingestion avoids per-command duplication and keeps
  commands focused on their core logic operating over a normalized args object.

---

## D3 — Phase 5 lineage command: DAG result shape and traversal

- **Date:** 2026-07-08
- **Status:** Adopted
- **Context:** Phase 5 implements `vdb lineage <logical-id>`. The report initially
  described a linear version chain (v1 → v2 → v3 via `previous-version`). We elected to
  include the `split-from` and `merged-from` lineage types in v1 (previously "reserved
  for later") so the result types are stable and account for branching/merging.
- **Decision:**
  1. **Result shape is a DAG**, not a flat list:
     ```json
     {
       "success": true,
       "action": "lineage",
       "result": {
         "logicalId": "log_...",
         "nodes": [ { "recordId", "logicalId", "version", "status", "isCurrent", "previousVersionId?" } ],
         "edges": [ { "type", "from", "to" } ]
       }
     }
     ```
  2. **Stable v1 lineage edge-type enum:** `previous-version`, `restored-from`,
     `split-from`, `merged-from`. The enum is fixed now even if some types are not yet
     populated by services.
  3. **Data source:** edges are read from the `relationships` table (lineage category,
     which mirrors version back-tracking and carries split/merge/restore); node metadata
     (version, status, isCurrent) is read from `record_versions`. Lineage relationship
     rows exist to support graph-traversal algorithms.
  4. **Traversal:** cross-record, bounded. `--depth <n>` with a **default of 20**, plus
     cycle protection.
  5. **Filters/ordering:** all statuses included by default; `--active-only` filters to
     the active chain; nodes ordered ascending by version, then by discovery order.
  6. **`previousVersionId`** is mapped onto version nodes for convenience, but **edges
     are authoritative** for relationships.
  7. **Errors:** unknown record → failure envelope with `NOT_FOUND`.
- **Rationale:** Modeling lineage as a graph up front means the result contract does not
  break when branching/merging lineage is produced. A relationships-backed read path
  aligns lineage with the broader graph model, and a bounded depth keeps traversal
  predictable and safe against cycles.

---

## D4 — Persisted module installation is a runtime dependency

- **Date:** 2026-07-28
- **Status:** Adopted
- **Context:** Vector already discovers command-only extensions from
  `VDB_COMMAND_PATHS`. SDLC/domain modules additionally define record schemas,
  relationship semantics, and validation that can affect records touched by any
  command. A module cannot safely be treated as loaded only for a command that
  explicitly names it.
- **Decision:** Installing a domain module persists, per namespace, its module ID,
  version, source kind/location, entrypoint, optional integrity identity, install
  provenance, and status. At startup Vector loads the deduplicated union of all
  active installed modules recorded in the database, in addition to any bootstrap
  locations supplied by trusted local configuration. The database source locator is
  constrained to configured trusted roots/package resolution; it is not an
  unrestricted code-execution instruction.
- **Failure policy:** If an active module is unavailable, incompatible, or fails its
  integrity check, Vector fails closed for operations that read or mutate records
  governed by that module. Diagnostic commands remain available to repair the
  installation.
- **Rationale:** Generic add, update, delete, relationship, import, and
  cross-namespace operations can affect module-governed state even when the user is
  performing another task. Persisted module provenance also makes the database
  interpretable and reproducible on another machine.

---

## D5 — Core-owned relationship governance uses a permissive default definition

- **Date:** 2026-07-28
- **Status:** Adopted
- **Context:** Modules require governed predicates and endpoint validation, while
  Vector must continue to support generic graph relationships, including a
  `related`/`relatedTo` relationship connecting arbitrary records.
- **Decision:** `relationship-type-definition`, `relationship-assertion`,
  `module-installation`, relationship-definition resolution, and core graph
  validation are Vector core concepts, not module-specific types. Relationship
  definitions resolve by exact namespace predicate, namespace default, then core
  default. Every validation control is optional: omitted source/target allow-lists
  mean any endpoint type is permitted; omitted cardinality, cycle, requiredness,
  storage-mode, and carry-policy settings mean that control is not enforced. The
  core default definition is intentionally permissive.
- **Rationale:** Modules tighten only the rules they explicitly own. They do not
  invalidate generic relationships or impose an SDLC vocabulary on unrelated graph
  data.

---

## D6 — Work breakdown is recursive `work-item --decomposes--> work-item`

- **Date:** 2026-07-28
- **Status:** Adopted
- **Context:** Work frequently needs recursive decomposition as its scope becomes
  clearer. Introducing a synthetic `ChildWorkItem` type would make a normal
  recursive hierarchy needlessly rigid.
- **Decision:** The SDLC module uses `work-item --decomposes--> work-item` for
  parent-to-constituent work breakdown. It is recursive, its inverse display/query
  label is `partOf`/`decomposedFrom`, and the SDLC definition marks this hierarchy
  acyclic. `contains` remains a general canonical container/parent-to-member
  predicate (for example, repository to code artifact), but is not the primary
  work-breakdown relation.
- **Rationale:** `decomposes` expresses the lifecycle meaning that parent work is
  advanced through its constituent work, while retaining arbitrary hierarchy depth
  without creating a second child-only record type.

---

## D7 — Domain validation evaluates proposed state inside the write transaction

- **Date:** 2026-07-28
- **Status:** Adopted
- **Context:** Preflight validation alone cannot verify cardinality, cycles,
  required links, assertion projections, or version-transition outcomes under
  concurrent writes. Validation after commit permits invalid graph states.
- **Decision:** A mutation performs syntax/schema/ref preflight, writes all proposed
  records, relationships, assertions, and projections through one transaction-aware
  unit of work, then runs core and applicable module validators against the
  transaction-visible proposed state. Any blocking violation throws a structured
  domain-validation error and rolls back the complete unit of work. Draft and
  incomplete-work rules are warnings until an explicit module lifecycle gate such as
  publish, complete, or approve.
- **Rationale:** This provides atomic graph invariants without making normal drafting
  impossible, and prevents partial successor versions or partial assertion changes.

---

## D8 — Namespace installation does not prohibit cross-namespace relationships

- **Date:** 2026-07-28
- **Status:** Adopted
- **Context:** Modules activate schemas and relationship policy per namespace, but
  SDLC traceability must connect repositories, shared libraries, and workspace
  evidence across namespaces.
- **Decision:** Module installation is namespace-scoped configuration, while module
  code is loaded process-wide from the union of active installations. A
  cross-namespace relationship is permitted when an explicit governing definition
  allows it and both endpoints can be resolved. It is stored as a canonical
  assertion with namespace-qualified logical/version endpoints, explicit
  authority/ownership, provenance, and—when introduced—authorization checks.
  Cross-namespace links are never ungoverned local direct edges.
- **Rationale:** This preserves local schema governance while allowing auditable,
  policy-controlled federation rather than treating namespaces as isolated graphs.

---

## D9 — Phase 2 evidence is exact, append-only, and module-owned

- **Date:** 2026-08-03
- **Status:** Adopted
- **Affected contracts:** Phase 2 core assertion/plan contracts (pending), SDLC
  module contract `1.x`, and Phase 2 persistence/command schemas (pending).
- **Context:** Phase 1 has versioned records, governed direct relationships, trusted
  module loading, and one core-owned transaction boundary. It does not yet have
  assertion persistence, snapshot capture, run/result ingestion, or applicability
  evaluation. Phase 2 must add evidence without treating a passing command, a branch
  name, a current pointer, or a design `validates` relationship as proof.
- **Decision:**
  1. Consequential evidence predicates use immutable, append-only `active`
     relationship assertions. Phase 2 does not close, correct, supersede, carry, or
     rewrite an assertion; Phase 3 owns those lifecycle operations. Direct Phase 1
     structural relationships remain direct.
  2. A proof claim is scoped to exact record-version endpoints, one immutable
     single-repository snapshot digest, and exact declared test/tool/criterion and
     authority inputs. The only returned applicability states are `eligible`,
     `associated`, `stale`, `inapplicable`, and `unverifiable`. No current pointer,
     branch/ref observation, confidence value, execution exit code, or `validates`
     design edge can infer a proof assertion.
  3. Phase 2 snapshot capture includes exactly one repository and selected material
     configuration, toolchain, and allow-listed environment digests. Workspace or
     multi-repository/release snapshots remain Phase 4.
  4. Modules submit declarative record/direct-relationship/assertion mutation plans
     to a generic core facade. Core owns validation, aliases, locking, transaction,
     rollback, and receipt generation; modules and commands receive neither a
     transaction nor a repository. Filesystem/Git inspection and test/build execution
     are explicit external effects, outside the durable transaction, and are reported
     as captured/executed versus recorded for retry.
  5. Actor kind and ID, issuer, ingester, verifier, source invocation, and declared
     authority are explicit provenance. Collection is allow-list based; raw
     environment dumps and secrets are denied. Agent or service authority cannot
     impersonate a human approval or cryptographic verification.
- **Rationale:** This preserves Phase 1 compatibility while making evidence scope,
  authority, non-persistence on rollback, and module/core ownership auditable. It
  adopts Phase 2 decisions P2-D1, P2-D2, P2-D3, P2-D5, and P2-D8; P2-D4, D6, D7,
  and D9 remain their supporting module/lifecycle rollout constraints.

---

## D10 — Phase 3 temporal correctness is generic, bitemporal, and fail-closed

- **Date:** 2026-08-04
- **Status:** Adopted
- **Affected contracts:** Phase 3 generic temporal core, relationship-definition data,
  temporal persistence, transfer, projection, query, and command contracts (pending).
- **Decision:** The project adopts Phase 3 decisions P3-D1, P3-D2, P3-D3, P3-D4,
  P3-D5, P3-D6, P3-D7, P3-D8, and P3-D9 as one implementation baseline:
  1. Core owns execution of all five declarative carry policies; modules provide no
     carry callback or executable expression.
  2. Direct edges and assertions use one canonical temporal segment/revision model while
     retaining their distinct identity and exact provenance.
  3. Valid time and recorded transaction time are non-interchangeable; core owns its
     clock and unknown valid time is explicit indeterminate material.
  4. Engineering transitions and later knowledge corrections have distinct append-only
     paths; corrections use revision compare-and-set lineage.
  5. Current projections are disposable derived state with numeric namespace source
     watermarks; local lifecycle writes update atomically, while import/rebuild lag is
     explicit and canonical reads remain available.
  6. `never` rejects automatically inherited successors before persistence; a separately
     authored governed relation remains distinct provenance.
  7. Immutable segment identity remains distinct from append-managed temporal revisions.
  8. A segment captures its exact definition/policy payload/digest at creation; history
     never resolves a later active definition to reinterpret recorded facts.
  9. Every successor-producing route enters the core lifecycle root transaction and
     receives a matching receipt, or fails closed with `TEMPORAL_ROUTE_UNAVAILABLE`
     before it writes a successor.
- **Open questions retained:** retention/compaction policy, final safe declarative
  selector grammar, and supported-deployment enforcement of PostgreSQL range/exclusion
  constraints remain open operational questions. They are not adopted as runtime
  behavior by this decision.
- **Rationale:** This adopts the Phase 03 design baseline while preserving D9 exact,
  append-only evidence guarantees. Runtime capability remains pending each owning Phase
  03 item and may not be inferred from this decision record alone.

---

## D11 — Phase 4 cross-repository operation is qualified, policy-gated, and disclosure-safe

- **Date:** 2026-09-10
- **Status:** Adopted
- **Affected contracts:** Phase 4 generic core (pending): `QualifiedLogicalRef`,
  `CrossNamespacePolicy` (`canCreate`/`canTraverse`), cross-namespace relationship
  assertion creation, `WorkspaceSnapshot` composition, federated traversal
  authorization/disclosure envelope, and proxy/alias collision-merge audit.
- **Context:** D8 already established that namespace installation does not prohibit
  cross-namespace relationships, but left cross-namespace endpoint identification,
  authorization, workspace-level snapshot composition, disclosure safety, and
  proxy/alias merge auditability undecided. Phase 04's proposed decisions
  (`P4-D1`–`P4-D6` in
  [phases/04/decisions.md](./workflows/sdlc/phases/04/decisions.md)) close those gaps
  and were reconciled against the actual current seams named in
  [phases/04/reconciliation-ledger.md](./workflows/sdlc/phases/04/reconciliation-ledger.md):
  `RelationshipMutationCoordinator.createInTransaction`
  (`src/core/relationships/RelationshipMutationCoordinator.ts`), `RelationshipService`
  (`src/core/storage/RelationshipService.ts`), `RelationshipAssertionService`
  (`src/core/assertions/RelationshipAssertionService.ts`), and the module/namespace
  registry (`ModuleInstallationService`, `ModuleLoader`, `ModuleRegistry` in
  `src/core/modules/`). None of those seams currently accept or authorize a
  cross-namespace endpoint; every cross-namespace route remains fail-closed
  (`CROSS_NAMESPACE_ROUTE_UNAVAILABLE`) until its owning Phase 04 item lands the named
  adapter.
- **Decision:** The project adopts Phase 04 decisions `P4-D1`, `P4-D2`, `P4-D3`,
  `P4-D4`, `P4-D5`, and `P4-D6` as one implementation baseline:
  1. A public cross-namespace reference is always a `QualifiedLogicalRef`
     (`namespace`, `logicalId`, optional `versionId`); a bare local ID is accepted
     only as same-namespace shorthand and is never resolved across a namespace
     boundary, and no core code infers namespace from context (`P4-D1`).
  2. Core owns a generic `CrossNamespacePolicy` evaluation seam
     (`canCreate`/`canTraverse`) invoked against both endpoint namespaces' loaded
     applicable modules; a relationship-type definition declares whether
     cross-namespace use is permitted for that predicate, and core rejects any
     cross-namespace write or traversal the policy or definition does not explicitly
     permit. No module-specific branch exists in the core evaluation seam (`P4-D2`).
  3. A cross-namespace relationship is always created as an explicit,
     authority-bearing relationship assertion, never as a same-namespace-style
     incidental direct edge. Endpoint resolution, both-namespace policy evaluation,
     the definition's cross-namespace permission check, and assertion writing with
     explicit provenance happen inside one transaction; rejection at any stage leaves
     no partial assertion or endpoint-resolution side effect persisted (`P4-D3`).
  4. `WorkspaceSnapshot` composes one or more immutable per-repository snapshots,
     each reusing Phase 02's single-repository `Snapshot` capture contract, plus
     workspace-level dirty/configuration/toolchain data; it is valid only when every
     participating repository's snapshot is itself valid per Phase 02 rules, and does
     not introduce a second, weaker capture path (`P4-D4`).
  5. Existence/type/title disclosure for a cross-namespace endpoint is restricted by
     the same `CrossNamespacePolicy.canTraverse` decision before any graph or semantic
     expansion runs. An unauthorized traversal returns a structured "denied" status;
     an unavailable namespace returns a structured "unavailable" status; neither is a
     false absence and neither silently disappears from a result set, and a
     denied/unavailable entry never carries content fields beyond its status envelope
     (`P4-D5`).
  6. A duplicated shared-library or component proxy is detected deterministically but
     is only merged through an explicit, auditable operation with before/after
     identity and a recorded actor; no automatic silent merge or delete is permitted,
     and a completed merge is itself an auditable, attributed record (`P4-D6`).
- **Open questions retained:** the following remain unresolved operational questions
  and are **not** adopted as runtime behavior by this decision:
  1. Final grammar for declaring a relationship-type definition's cross-namespace
     permission (allow-list of namespace pairs vs. a boolean plus policy delegation).
  2. Whether `WorkspaceSnapshot` requires all participating repositories to be
     captured in one atomic operation, or may accumulate per-repository captures over
     a bounded window.
  3. Retention/compaction policy for denied/unavailable traversal audit records.
  4. Whether release/deployment manifest ingestion is SDLC-module-owned end-to-end or
     requires a generic core ingestion façade analogous to Phase 02 run/result
     ingestion.
- **Rationale:** This adopts the Phase 04 design baseline while preserving D8's
  namespace-installation-is-not-isolation boundary, D9's exact, append-only evidence
  guarantee (no cross-namespace assertion may be a same-namespace-style direct edge or
  bypass append-only evidence), and D10's immutable historical policy snapshot
  guarantee (a cross-namespace assertion remains subject to Phase 03 carry-policy
  execution and captured-policy provenance once available for its predicate). Runtime
  capability remains pending each owning Phase 04 item and may not be inferred from
  this decision record alone.

---

## D12 — Phase 5 embedding and retrieval are mandatory, queued, retry-bounded, and authorization-safe

- **Date:** 2026-09-11
- **Status:** Adopted
- **Affected contracts:** Phase 05 generic embedding core, generic embedding
  queue, worker/doctor/status commands, and cross-namespace retrieval
  authorization (all pending): queue table + row-claim query, whole-record
  embedding-text builder, bounded-retry worker, concurrent-worker-safe claim,
  provider/model-change re-queue procedure, derived retrieval document
  schema, and `CrossNamespacePolicy.canTraverse`-gated semantic expansion.
- **Context:** D8 already established that namespace installation does not
  prohibit cross-namespace relationships; D11 already authorized the
  disclosure seam and the generic core authorization evaluation
  (`CrossNamespacePolicy` `canCreate`/`canTraverse`). Phase 05's proposed
  decisions (`P5-D1`–`P5-D8` in
  [phases/05/decisions.md](./workflows/sdlc/phases/05/decisions.md)) close
  the embedding-reliability and retrieval-safety gaps and were reconciled
  against the actual current seams named in
  [phases/05/README.md#current-source-reconciliation](./workflows/sdlc/phases/05/README.md#current-source-reconciliation):
  `RecordService.embedCommittedRecord` and `createInTransaction`

- **Decision:** The project adopts Phase 05 decisions `P5-D1`, `P5-D2`,
  `P5-D3`, `P5-D4`, `P5-D5`, `P5-D6`, `P5-D7`, and `P5-D8` as one
  implementation baseline:
  1. A `record_kind ∈ {user, imported}` write must reach a durable embedding
     lifecycle outcome (`completed` or terminal `failed` after bounded
     retries) from every write path, including compound/mutation-plan writes;
     `record_kind ∈ {system, schema}` remains exempt from this requirement;
     the absence of a working embedding provider is surfaced via `doctor` as
     a hard error, never silently tolerated (`P5-D1`).
  2. The embedding-text builder composes content, payload, title, summary,
     and tags into one whole-record text; `metadata` remains excluded from
     the text sent to the embedding provider (`P5-D2`).
  3. Core owns a single generic embedding-queue table and the
     `vector embeddings process` / `vector embeddings status` commands; no
     module-owned embedding worker, queue table, or scheduling mechanism is
     permitted (`P5-D3`).
  4. A failed embedding attempt retries automatically with exponential
     backoff up to a bounded attempt count tracked on the queue row; after
     the bound is exhausted, the row transitions to a terminal `failed`
     state requiring an explicit requeue; no unbounded automatic retry
     exists (`P5-D4`).
  5. The queue row-claim mechanism (`SELECT … FOR UPDATE SKIP LOCKED`)
     guarantees that two or more concurrent `vector embeddings process`
     invocations never claim, embed, or write the outcome for the same
     queue row twice (`P5-D5`).
  6. Changing the configured embedding provider or model is treated as an
     intentionally disruptive operator action: it re-queues every eligible
     record for recalculation under the new provider/model; `doctor` /
     `vector embeddings status` report queue depth and a rolling-window
     throughput-derived estimated-time-remaining without persisting
     throughput state (`P5-D6`).
  7. A relationship-aware derived retrieval document always records its
     exact `sourceAssertionIds`, `sourceVersionIds`, `sourceWatermark`,
     valid+transaction scope, embedding model/version, and algorithm
     version; it is invalidated and rebuilt whenever any source assertion
     changes, and it is never treated as proof of the relationship it
     summarizes — only the underlying assertions are proof-eligible per
     Phase 02's evidence model (`P5-D7`).
  8. Any Phase 5B semantic expansion, derived-summary creation, or
     context-bundle assembly that could disclose existence/type/title/
     content across an authorization boundary evaluates the same
     `CrossNamespacePolicy.canTraverse` decision Phase 04 already uses,
     before expansion — not a second, independently implemented
     authorization mechanism (`P5-D8`).

  (`src/core/storage/RecordService.ts`),
  `PostgresSearchProvider.vectorSearch`
  (`src/core/search/PostgresSearchProvider.ts`),
  `CurrentContextService.get`
  (`src/core/context/CurrentContextService.ts`), and
  `CrossNamespacePolicy.canTraverse`
  (`src/core/relationships/crossNamespacePolicy.ts`). None of those seams
  currently satisfy `P5-D1` through `P5-D7`; `P5-D8`'s seam already exists
  and is fail-closed via `DenyAllCrossNamespacePolicy.canTraverse`. Every
  Phase 5A route remains unavailable until its owning `P5A-*` item lands
  the named adapter.


- **Decision:** The project adopts Phase 05 decisions `P5-D1`, `P5-D2`,
  `P5-D3`, `P5-D4`, `P5-D5`, `P5-D6`, `P5-D7`, and `P5-D8` as one
  implementation baseline:
  1. A `record_kind ∈ {user, imported}` write must reach a durable embedding
     lifecycle outcome (`completed` or terminal `failed` after bounded
     retries) from every write path, including compound/mutation-plan writes;
     `record_kind ∈ {system, schema}` remains exempt from this requirement;
     the absence of a working embedding provider is surfaced via `doctor` as
     a hard error, never silently tolerated (`P5-D1`).
  2. The embedding-text builder composes content, payload, title, summary,
     and tags into one whole-record text; `metadata` remains excluded from
     the text sent to the embedding provider (`P5-D2`).
  3. Core owns a single generic embedding-queue table and the
     `vector embeddings process` / `vector embeddings status` commands; no
     module-owned embedding worker, queue table, or scheduling mechanism is
     permitted (`P5-D3`).
  4. A failed embedding attempt retries automatically with exponential
     backoff up to a bounded attempt count tracked on the queue row; after
     the bound is exhausted, the row transitions to a terminal `failed`
     state requiring an explicit requeue; no unbounded automatic retry
     exists (`P5-D4`).
  5. The queue row-claim mechanism (`SELECT … FOR UPDATE SKIP LOCKED`)
     guarantees that two or more concurrent `vector embeddings process`
     invocations never claim, embed, or write the outcome for the same
     queue row twice (`P5-D5`).
  6. Changing the configured embedding provider or model is treated as an
     intentionally disruptive operator action: it re-queues every eligible
     record for recalculation under the new provider/model; `doctor` /
     `vector embeddings status` report queue depth and a rolling-window
     throughput-derived estimated-time-remaining without persisting
     throughput state (`P5-D6`).
  7. A relationship-aware derived retrieval document always records its
     exact `sourceAssertionIds`, `sourceVersionIds`, `sourceWatermark`,
     valid+transaction scope, embedding model/version, and algorithm
     version; it is invalidated and rebuilt whenever any source assertion
     changes, and it is never treated as proof of the relationship it
     summarizes — only the underlying assertions are proof-eligible per
     Phase 02's evidence model (`P5-D7`).
  8. Any Phase 5B semantic expansion, derived-summary creation, or
     context-bundle assembly that could disclose existence/type/title/
     content across an authorization boundary evaluates the same
     `CrossNamespacePolicy.canTraverse` decision Phase 04 already uses,
     before expansion — not a second, independently implemented
     authorization mechanism (`P5-D8`).


- **Open questions retained:** The following remain unresolved operational
  questions and are **not** adopted as runtime behavior by this decision:
  1. Final field-selection extension point for a module needing embedding
     text different from the generic content/payload/title/summary/tags
     default (P5-D2 does not resolve this; it only fixes the generic
     default).
  2. Whether hybrid reranking/path scoring beyond RRF (P5B-06) is adopted
     as in-scope runtime work or narrowed back to a documentation-only
     exploration — deferred to that row's own Design step per the todo
     ledger.
  3. Exact backoff schedule constants (base delay, multiplier, max attempts) for
     P5-D4 — left to P5A-02's Design step to fix against real provider
     rate-limit behavior.
- **Rationale:** This adopts the Phase 05 design baseline while preserving
  D8's namespace-installation-is-not-isolation boundary, D9's exact,
  append-only evidence guarantee (a derived retrieval document under P5-D7
  is never treated as proof — only the underlying assertions are
  proof-eligible), D10's immutable historical policy snapshot guarantee
  (the embedding queue's durable row state is preserved as the canonical
  record of pending/terminal outcomes), and D11's qualified, policy-gated,
  disclosure-safe seam (P5-D8 reuses the existing `canTraverse` decision
  rather than introducing a second authorization mechanism). Runtime
  capability remains pending each owning Phase 05 item and may not be
  inferred from this decision record alone.

---

## D13 — Phase 06 Workflow/SDLC automatic execution is interlaced, policy-gated, and runner-observed

- **Date:** 2026-09-15
- **Status:** Adopted
- **Affected contracts:** Proposed generic Workflow target, readiness, queue,
  attempt, lease, context-bundle, and recovery capabilities; SDLC planned-commit
  provider and policy; external runner protocol; and existing Phase 02
  snapshot/run/result ingestion. The implementation order and evidence are owned
  by [Phase 06](./workflows/sdlc/phases/06/todo.md); no affected Phase 06 runtime
  capability is available by this decision alone.
- **Context:** The generic Workflow detailed design defines cross-domain durable
  coordination but is not an implementation ledger. Phase 06 makes SDLC
  `planned-commit` the first reference target, while retaining Workflow as generic
  core-owned infrastructure. D9 established exact append-only evidence and the
  separation between external effects and durable recording. The Phase 06 design
  and automation lessons require an implementor to operate only through an
  isolated runner host, never with direct Vector/PostgreSQL authority.
- **Decision:** The project adopts Phase 06 decisions `P6-D1`, `P6-D2`, `P6-D3`,
  `P6-D4`, `P6-D5`, `P6-D6`, and `P6-D7` as one implementation baseline:
  1. Generic Workflow owns domain-neutral durable operational control state,
     projections, queue, attempts, leases, context-bundle lifecycle, and recovery;
     SDLC is the first `WorkflowTargetProvider` and contributes domain readiness,
     completion, and policy interpretation through public façades only. No module
     owns Workflow DDL (`P6-D1`).
  2. Dispatch eligibility evaluates deterministic hard prerequisites before any
     score or inference signal. The exact selected policy may choose
     auto-dispatch, human question, human approval, more design, or blocking;
     human approval is not a universal dispatch prerequisite. Planning inference
     retains producer, profile/version, bounded input, uncertainty, and
     disposition, and never grants authority or overrides a hard block (`P6-D2`).
  3. A planned commit contains or exactly references a finalized execution package.
     A deterministic final-handoff compiler validates exact inputs, canonicalizes,
     redacts, budgets, and renders that finalized package with attempt controls; it
     is not an agent role, does not invoke a model, and does not re-synthesize
     intent (`P6-D3`).
  4. Queue formation and claim behavior are deterministic and durable. PostgreSQL,
     rather than an in-memory scheduler, is authoritative for generic Workflow
     control state; future domain modules can consume the same contracts without
     SDLC vocabulary or private storage (`P6-D4`).
  5. An external runner host receives only an attempt/lease/claim-token-scoped
     capability, provisions the assigned isolated workspace and approved tools, and
     independently captures Git and declared command outcomes. The implementor
     reports to that host only and cannot directly write workflow/Vector storage,
     self-approve, or self-certify evidence (`P6-D5`).
  6. Runner-captured candidate commits and validation checkpoints are automatically
     submitted through existing Phase 02 ingestion with source idempotency. A
     missing acknowledgement after an external effect is `executed-not-recorded`:
     reconciliation retries ingestion, not the unknown effect. Bounded repair uses
     sanitized captured feedback and appends candidate `N+1`; candidate completion
     requires durable independently captured receipts, not an agent assertion
     (`P6-D6`).
  7. Phase 06 proves only the W1–W6 automatic candidate-completion path. Review,
     accept/revise cycles, human unblocking, and broader planning/decomposition
     automation are Phase 07 work; semantic enrichment and broad orchestration
     remain deferred (`P6-D7`).
- **Open questions retained:** The following remain implementation-design questions,
  not adopted runtime behavior:
  1. Exact runner transport, authentication, and capability-rotation protocol.
  2. Exact worktree/container isolation mechanism and host-level enforcement.
  3. Exact normalization and migration sequence for generic Workflow operational
     tables, including queue/lease/recovery indexes and retention.
- **Rationale:** The adoption preserves D9's exact append-only evidence boundary:
  an observed command outcome is not automatic proof or acceptance, and an agent
  assertion is never evidence. It preserves the module boundary by requiring
  domain-neutral core migrations for generic Workflow storage, while allowing SDLC
  to remain a portable provider. Runtime capability remains pending its owning
  Phase 06 item and may not be inferred from this decision record.
