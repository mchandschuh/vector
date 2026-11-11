# Phase 2 Data Flows

## Normative flow contract
Each flow below defines the target-state behavior of the named lifecycle operation.
An implementation must specify and test the following elements before promoting its
command or schema to `phase-2-enabled`:

1. **Entry and inputs** — command/API, normalized closed input, actor/source
   provenance, and every required logical or exact record-version reference.
2. **Read boundary** — trusted external reads, records/definitions resolved, and
   redaction/canonicalization that occurs before a durable transaction.
3. **Plan and validation** — deterministic aliases/operations, idempotency identity,
   governing definitions, and validation against transaction-visible candidate state.
4. **Commit boundary** — the one core-owned transaction, durable records, direct
   relationships, assertions, and observation/reuse behavior it may produce.
5. **Receipt and recovery** — exact IDs/versions/digests, applicability or warnings,
   external-side-effect state, stable rejection code, and safe retry/read-after-
   rejection requirement.

Specialized documents remain normative for their concerns: [snapshot capture](./snapshot-model.md),
[evidence applicability](./evidence-model.md), [transaction validation](./validation.md),
[storage/idempotency](./persistence.md), and [command envelopes](./commands.md).

## Shared plan and idempotency semantics
Every mutating flow submits a canonical plan with deterministic local aliases and a
source authority plus idempotency key. The key binds the canonical normalized payload,
not an invocation timestamp or receipt formatting. The first accepted payload commits
one receipt; an exact repeat returns that durable identity as `unchanged`; the same
key with a different canonical payload fails `MUTATION_PLAN_CONFLICT` without a
write. Snapshot content identity is its canonical manifest digest, while runs,
reviews, evidence verification observations, planning recipes, and clarification
transitions retain their separate source identities so genuine reruns or successor
versions append rather than collide. Every receipt identifies plan/correlation ID,
source identity, created and unchanged aliases, and the canonical payload digest.

## Relationship storage by flow
Every edge below captures exact endpoint versions and its governing active definition.
The `asserted` rows use the generic assertion service and require their stated
evidentiary/logical policy; `direct` rows use the governed relationship facade and
remain traceability rather than proof unless another asserted fact says otherwise.

| Flow | Asserted relationships | Direct relationships |
| --- | --- | --- |
| Snapshot/Git | `derivedFrom` (snapshot → commit projection; provenance only) | None |
| Run ingestion | `executes`, `executedAgainst`, `produces`, and admitted scoped `supports`/`contradicts` | None |
| Review ingestion | `executedAgainst`, `reviewOf`, review-produced evidence, and any admitted evidence assertion | None |
| Planning | None | Phase 1 structural links, including `validates`; they never imply observed proof |
| Clarification | None | `clarifies` and optional `resolvedBy` |
| Evidence/gate queries | None; read existing assertions only | None; read existing direct links only |

No convenience flow may create a differently stored equivalent of one of these
relationships. `modifies` remains the separately governed direct implementation
traceability policy and is not created implicitly by capture, run, review, or query.

## 1. Snapshot capture
**Entry and inputs:** `sdlc snapshot capture` accepts a trusted repository-root
locator plus the closed capture policy, actor, source invocation, and optional
idempotency identity.

**Read boundary:** The module adapter inspects the trusted repository root with
bounded Git/process calls, canonicalizes and redacts the candidate, and verifies
commit/tree/index/patch/config/toolchain inputs before any write.

**Plan and validation:** Dry-run returns the deterministic capture plan. The real
operation resolves the repository and active SDLC definitions, rechecks worktree
inputs immediately before execution, and rejects or recaptures a changed candidate.

**Commit boundary and receipt:** The generic mutation-plan service atomically
creates or reuses the snapshot only from its canonical manifest. For a clean capture,
it must resolve or create the immutable commit projection and record the snapshot's
`derivedFrom` provenance. A dirty or incomplete capture may retain an available base
projection but must report that link as provenance only, never as snapshot identity or
commit proof. It records a ref observation only when the caller requested a named ref
and Git resolved it; detached HEAD, missing refs, shallow/partial-clone limits, and
unavailable projections are explicit completeness states, not fabricated facts. The
receipt returns exact IDs, versions, digest, reuse state, warnings, and capture
invocation.

`sdlc git ingest-commit` independently persists/reuses a projection by repository
authority, object format, and full OID. `sdlc git observe` independently appends a
ref→OID observation using its source observation identity; neither command mutates a
snapshot or turns a mutable ref into an identity anchor. Capture may invoke their
same plan operations only when its inspected candidate supplies those facts.

`sdlc snapshot capture` → module adapter inspects trusted repository root with bounded Git/process calls → canonicalizes and redacts candidate → verifies commit/tree/index/patch/config/toolchain inputs → dry-run returns deterministic plan → generic mutation-plan service atomically creates/reuses snapshot, commit projection, ref observation, and asserted derivation links → receipt.

No database transaction is held while invoking Git. State is rechecked immediately before execution; changed worktree inputs produce a conflict/new candidate rather than mislabeled capture.

## 2. Execution ingestion
**Entry and inputs:** `sdlc run ingest` accepts one normalized local/CI report,
source authority/idempotency identity, exact snapshot, executed test/tool versions,
and optional exact claim versions and declared scope.

**Read boundary:** It resolves the referenced records, definitions, source policy,
and report/tool identities without altering the supplied observation.

**Plan and validation:** The module builds a deterministic run/result/relationship
plan with local aliases in this order: snapshot/test references, `execution-run`,
`executes`/`executedAgainst`, `execution-result`, `produces`, then scoped claim
assertions. Core first resolves all existing refs and aliases, validates record and
relationship shape, and materializes the run/result/producer candidates in the
transaction-visible graph. The evaluator then reads that candidate graph plus the
resolved claim versions and decides each proposed claim independently. An eligible
claim is admitted as `supports`/`contradicts`; a non-eligible requested proof claim
is rejected with `EVIDENCE_APPLICABILITY_REJECTED` and rolls back the whole plan.
An observation may instead be intentionally recorded without such a claim; later
query evaluation can report it as associated, stale, inapplicable, or unverifiable.
The evaluator never relies on the assertion it is deciding, so no circular proof
chain is possible.

**Commit boundary and receipt:** One core transaction writes all admitted run,
result, relationship, and assertion facts or writes none. The receipt identifies
created/unchanged facts, their exact versions, and the policy decisions.

Parse normalized local/CI report → resolve exact test/tool versions, snapshot, and intended claim versions → module builds run + result + `executes`/`executedAgainst`/`produces` + optional scoped `supports`/`contradicts` plan → applicability policy evaluates proposed graph → one core transaction commits or rolls back.

## 3. Run-and-record convenience
**Entry and inputs:** `sdlc test record -- <argv>` receives an explicitly declared
argv, timeout/output limits, capture policy, actor, source invocation, and the
ingestion mapping for its expected observation.

**Read boundary:** It captures a pre-execution snapshot and executes only the
declared argv without shell interpolation; process output is bounded and redacted.

**Plan and validation:** After execution, the module normalizes the observation and
constructs the same immutable ingestion plan used by `run ingest`; dry-run reports
the intended capture/ingestion plan but invokes neither a database write nor argv.

**Commit boundary and receipt:** Only the ingestion plan is transactional. Its
receipt distinguishes capture, process execution, and durable-recording status and
supplies the exact retry material when the latter fails.

The process status is one of `not-started`, `spawn-failed`, `completed`, `timed-out`,
`signalled`, `output-limited`, or `report-invalid`; exit/signal, truncation, and
redacted diagnostics remain distinct. A completed non-zero/timeout/signal observation
may be ingested as a normalized failed/error/cancelled result when its snapshot and
report mapping are exact. A spawn failure or invalid report creates no run unless a
caller later supplies an explicit normalized observation. After any process start,
the retry artifact contains the immutable snapshot ID/digest, argv digest, bounded
redacted output/report locator+digest, normalized candidate (when available), source
authority, and idempotency key. Persistence failure returns `executed but not
recorded`; retrying performs ingestion only and never reruns argv.

`sdlc test record -- <argv>` is explicitly opt-in: capture pre-execution snapshot; execute argv without shell interpolation and with timeout/output limits; collect exit/signal/report; then ingest one immutable run plan. If execution occurs but persistence fails, output must state **executed but not recorded** and provide a redacted retry artifact/idempotency key; it must never claim atomicity across the external process and database.

## 4. Review ingestion
**Entry and inputs:** `sdlc review ingest` accepts an external review identity/round,
reviewer authority, exact reviewed snapshot and targets, structured findings,
disposition, source identity, and any separately supplied attestation.

**Read boundary:** It resolves the captured snapshot, reviewed versions, and
applicable definition/policy authority before constructing a plan.

**Plan and validation:** The module validates review finding/disposition shape,
exact target/snapshot scope, reviewer authority, and optional evidence envelope
semantics against the candidate graph. Each finding has a stable ID, severity,
affected exact refs, owner, disposition, and required revalidation evidence; a
resolution is a recorded finding state, not a mutation of an earlier round.

**Commit boundary and receipt:** One transaction records the immutable review,
`reviewOf`/`executedAgainst` relationships, and permitted evidence facts. The
receipt retains exact review/snapshot IDs and staleness warnings without rewriting a
prior round.

At query/audit time, a review is compared only to an explicitly selected later
`ref-observation` for the same repository authority and named ref, or to a caller's
explicit snapshot/OID scope. A different observed OID yields `REVIEW_HEAD_CHANGED`
and stale applicability; equal OID preserves the review's exact snapshot scope but
does not make it proof for another snapshot. No comparable ref/OID yields an
explicit unavailable/associated warning rather than assumed freshness. A changed
head, unresolved required finding, or policy-required independent authority demands
a new review round with a new exact snapshot; it cannot be repaired in place.

Capture/resolve exact reviewed snapshot/head → ingest review round with embedded findings
and disposition → create `reviewOf`, `executedAgainst`, and any explicit scoped
evidence assertions. `execution-result` is never created for a review; a separately
supplied attestation may be an `evidence` record produced by the review. A later
head/ref observation does not rewrite the review; query/audit reports
`REVIEW_HEAD_CHANGED` until another round is recorded.

## 5. Planning convenience workflows
**Entry and inputs:** Lifecycle planning commands accept a closed template input,
actor/source provenance, exact referenced artifacts, and optional clarification
payloads.

**Read boundary:** The module resolves existing records and governing definitions;
template expansion is inspectable and cannot consult unbounded external state.

**Plan and validation:** Each command emits a deterministic dry-run plan of
individually addressable Phase 1 records/direct links, then applies the same schema,
relationship, and lifecycle validation as the generic paths.

**Commit boundary and receipt:** The generic plan service commits the entire recipe
or none of it and reports created/unchanged facts, versions, assumptions, and open
questions. It never emits an execution-evidence claim.

Module commands such as `sdlc requirement plan` or `sdlc change plan` construct several Phase 1 records/direct links in one generic plan (requirement, decision, work hierarchy, test design) and return all IDs/receipts. They do not fabricate execution evidence. Templates are module versioned, inspectable, dry-runnable, and overrideable.

### Compound-plan atomicity boundary

The core transaction covers every durable plan stage: record creation, direct-link
creation, assertion creation, and idempotency-receipt persistence. A fault at any
stage rolls back the whole durable graph and receipt. Snapshot capture and any caller
executed external process occur before this boundary and therefore cannot be rolled
back; their receipts must report the external effect truthfully and direct callers to
recapture or retry ingestion with the same idempotency key, never rerun merely to
repair durable persistence.

## 6. Evidence query
**Entry and inputs:** `sdlc evidence show <anchor>` accepts a namespace anchor,
requested current or exact version scope, deterministic traversal/pagination bounds,
and optional applicability policy selection allowed by the loaded module.

**Read boundary:** It resolves the anchor, explicit assertions, their exact endpoint
records, referenced snapshots/evidence, and current-subject views without mutation.

**Evaluation and receipt:** The SDLC evaluator calculates applicability at query
time and returns a deterministic, ID-complete report with reasons and warnings; it
does not cache a timeless proof decision or create semantic candidates. Every
assertion appears once in an applicability-state group: `eligible`, `associated`,
`stale`, `inapplicable`, or `unverifiable`. `contradictory` is instead a derived
conflict grouping that references its member assertions; `missing` identifies a
requested claim/scope for which no eligible assertion exists and is not an assertion
state.

The report sorts each state group by qualified target ref, predicate, source
ingestion sequence, and assertion ID; conflict and missing groups use the same target
ordering. It returns a stable page cursor over that total order, the exact requested
anchor/version scope, all included assertion/endpoint/snapshot/run/result IDs, and
machine-readable reason codes. A cursor never silently changes current-anchor
resolution: callers must refresh a current-anchor query when its resolved version
changes.

Resolve exact/current anchor → load explicit assertions and referenced records/snapshots → module evaluates applicability for requested current/explicit version scope → return the five applicability-state groups plus derived contradictory and missing groups, with reasons and exact IDs. No semantic candidates are included.

## 7. Clarification-request lifecycle
**Entry and inputs:** `sdlc clarify ask` accepts a closed multi-question payload with
stable question IDs, rationale, affected exact refs, required flags, gate targets,
assumptions, intended answer authority, and source provenance. `answer`, `cancel`,
and `reopen` name the request and current version plus the affected stable question
IDs; only `answer` may supply answer values and answer-bearing artifacts.

**Plan and validation:** Ask creates one versioned request and direct `clarifies`
links. Answer validates the declared human/user authority, preserves every prior
question and answer, creates a successor request version, and may atomically create
an explicitly requested decision/requirement plus `resolvedBy` links. Cancel/reopen
also create successor versions; they never delete question history. Unknown/stale
question IDs, altered wording, or agent-attributed human answers reject the plan.

**Commit boundary and receipt:** One plan writes the successor request and optional
answer-bearing facts/links or rolls back all of them. The receipt returns request and
question IDs, current status, answers/assumptions, affected refs, and only the gates
blocked by unresolved required questions. List/show are read-only and never infer an
answer from an agent proposal or default.

Ask → validate question contract and authority → create request + `clarifies` links;
answer/cancel/reopen → validate current version/question IDs → create successor
history and optional answer facts → return targeted gate state and exact IDs.

## 8. Lifecycle gate and completion evaluation
**Entry and inputs:** An explicit gate request names one supported gate
(`design-approve`, `test-plan-approve`, `implementation-start`, `evidence-attest`,
`review-approve`, or `work-complete`), its anchor/current-or-exact version scope,
actor kind/ID and declared authority, and deterministic traversal bounds.

**Read boundary:** The module resolves the current exact anchor and required
requirements, artifacts, tests, snapshots, results, reviews, evidence, and
clarification-request versions. It evaluates only open required questions targeted to
the requested gate; unrelated or non-required questions remain visible warnings and
do not globally block drafting.

**Evaluation and receipt:** Module policy evaluates authority plus the exact required
state, including scope partitions and applicable/stale/conflicting/missing evidence.
It returns `allowed`, `blocked`, and `warning` collections with stable reason codes,
exact IDs/versions, and every unmet prerequisite. The result is read-only: neither an
`allowed` decision nor an authority declaration creates an approval, completion,
attestation, or evidence observation. A caller that records such a fact must use its
separate validated mutation flow.

Resolve gate + anchor → resolve current/exact dependency graph and targeted
clarifications → evaluate module completion/authority policy → return deterministic
allow/block/warning decision with IDs and reasons; perform no durable mutation.

## 9. Failure, recovery, and unavailable reads
**Entry and inputs:** Every mutating flow records its normalized input, correlation
and source identity before attempting a durable plan; only safe/redacted diagnostics
may be retained or returned.

**Plan and validation:** Plans validate before writes and again inside the core
transaction. A stable error identifies the rejected ref, digest, policy, or module
validator condition.

**Commit boundary and receipt:** A failed durable plan rolls back all of its candidate
records, direct links, assertions, and idempotency state. The receipt distinguishes
that rollback from any preceding external capture or execution effect and directs a
safe retry or recapture.

Every plan validates before writes and again transactionally. Missing refs, changed
idempotency payload, invalid digest, endpoint/policy error, unsupported proof scope,
or module validator error produces no durable subset. Stable errors use generic
`MUTATION_PLAN_INVALID`/`MUTATION_PLAN_CONFLICT`/`ASSERTION_CONTRACT_INVALID` and
module reason codes such as `SNAPSHOT_DIGEST_MISMATCH`,
`EVIDENCE_APPLICABILITY_REJECTED`, `REVIEW_HEAD_CHANGED`, and
`CLARIFICATION_ANSWER_AUTHORITY_INVALID`. Each error includes only redacted safe
diagnostics, affected exact refs where known, external-effect state, and a prescribed
next action: correct input, recapture, retry ingestion with the recorded key, or
create a successor observation.

Read flows never conceal unavailable retained material. A missing/deleted/external
artifact locator, unsupported verification format, or expired retention item remains
an ID-bearing result with availability/retention reason and evaluates as
`unverifiable` or `associated` according to policy. It is never converted to a
successful verification, silently omitted from a trace, or used to erase the durable
envelope/result that references it.

## Implementation and proof traceability
The following compact traces are mandatory implementation/audit paths. They complement
rather than replace the normative [validation](./validation.md), [audit matrix](./audit-matrix.md),
and [test plan](./test-plan.md).

| Flow trace | Validation focus | Audit rules | Required fixture / operator proof |
| --- | --- | --- | --- |
| Capture → canonical manifest → snapshot/provenance receipt | Digest, clean/dirty scope, redaction, recheck | `sdlc.snapshot.integrity`, `sdlc.snapshot.dirty-scope`, `sdlc.capture.recheck`, `sdlc.capture.secret-redaction` | Clean/dirty temporary-Git capture and verify; changed-input rejection and strict audit readback |
| Normalized report → candidate run/result → scoped assertion receipt | Exact refs, producer partition, applicability ordering, rollback | `core.assertion.endpoint`, `core.assertion.atomicity`, `core.plan.rollback`, `sdlc.run.snapshot-required`, `sdlc.result.producer`, `sdlc.evidence.applicability`, `sdlc.evidence.scope-outcome` | Pass/fail/skipped/error and unrelated-version rejection with read-after-rejection |
| Capture → argv subprocess → retry artifact or ingestion receipt | No shell interpolation, bounds, external-effect truthfulness | `sdlc.execution.boundary`, `sdlc.execution.retry` | Timeout/signal/output-limit/persistence-failure operator scenarios; retry does not rerun argv |
| Review round → findings → later ref comparison | Exact snapshot, authority, required finding revalidation, changed head | `sdlc.review.invalidated`, `sdlc.review.finding-revalidation`, `sdlc.agent.authority` | Changed-head review and unresolved-finding replacement-round fixture |
| Clarification request → successor answer/cancel/reopen → gate result | Stable question identity, answer authority, targeted gates | `sdlc.clarification.integrity`, `sdlc.clarification.open-required`, `sdlc.clarification.authority`, `sdlc.clarification.links-transition` | Partial-answer/history and agent-attributed-human-answer rejection fixture |
| Evidence/gate query → applicability/conflict/missing report | Deterministic ordering, exact IDs, no semantic inference | `sdlc.evidence.stale`, `sdlc.evidence.conflict`, `sdlc.trace.unsupported-claim`, `sdlc.query.determinism`, `sdlc.gate.read-only` | Gold fixture plus fresh-process `sdlc evidence show`/trace/gate output |

Each implementation must retain the corresponding command receipt, JSON output, and
audit step IDs as evidence; prose or a passing unrelated unit test cannot substitute
for these named operator-visible proofs.
