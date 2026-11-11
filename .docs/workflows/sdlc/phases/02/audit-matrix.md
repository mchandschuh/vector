# Phase 2 Audit Matrix

All findings use stable rule ID, owner, severity, code, message, affected exact refs,
applicability/proof details, and evidence query basis. Implemented rules require
executable owners in the audit manifest.

## Rule-record contract

Every row is **planned** until its owner is implemented, listed in the audit manifest,
and covered by its named fresh-process operator proof. The Phase 2 SDLC rows in the
matrix below now meet those promotion conditions: `audit.sdlc-evidence` owns all
30 `sdlc.*` IDs and its `B12` fixture proves their complete emitted set. Core rows
retain the evidence status reported by the Phase 1/2 coverage check. An audit finding
for a row records the following envelope:

| Field | Required contract |
| --- | --- |
| `ruleId` / `reasonCode` | The table rule ID plus a stable owner-defined reason code; no free-text-only rejection or warning. |
| `owner` / `timing` / `severity` | Exactly the matrix values; `warning/error by gate` resolves to error only for the named blocking gate. |
| `exactRefs` / `queryBasis` | Qualified logical and record IDs plus command/query, selected exact/current scope, bounds, cursor/watermark, and policy version where applicable. |
| `proof` | Command receipt, JSON query output, fixture identity, and audit step ID; narrative or unrelated test output is insufficient. |
| `recovery` | Correct input and rerun dry-run; recapture; retry ingestion with the same key; create a successor observation; or request clarification. Rejection requires read-after-rejection non-persistence when the flow is mutating. |

The matrix query column defines the invariant. The owner supplies its stable reason-code
set and manifest fixture/audit-step mapping before the row becomes implemented.

## Implemented SDLC provider and operator-proof ledger

The registered `modules/sdlc` providers emit all 30 `sdlc.*` rule IDs below with
exact record references, deterministic `reasonCode`, `queryBasis`, proof, and recovery
fields. `scripts/test/audit-manifest.json` maps every one to
`audit.sdlc-evidence`; the copied-trusted-module strict audit's `B12` fixture creates
representative material and asserts the exact complete sorted rule set. Provider unit
tests cover the provider-specific positive finding paths. This proves executable rule
ownership, not behavior outside the audit's stated non-goals.

| Rule ID | Owner | Timing | Severity | Query / required outcome |
|---|---|---|---|---|
| `core.assertion.endpoint` | core | write | error | exact logical/version endpoint consistency |
| `core.assertion.definition` | core | write/read | error | active definition and captured owner provenance |
| `core.assertion.atomicity` | core | write/audit | error | no partial plan/assertion graph |
| `core.assertion.policy` | core | write | error | predicate/category/storage mode, confidence, actor, evidence/snapshot metadata, and protected-lineage restrictions validate |
| `core.plan.validation` | core | dry-run/write | error | dry-run and commit use the same deterministic aliases, resolved refs, definition ownership, and candidate validation |
| `core.plan.idempotency` | core | write/audit | error | same source key/canonical payload reuses identity; changed payload rejects with no write |
| `core.plan.rollback` | core | write/audit | error | any schema, ref, relationship, or validator rejection rolls back records, links, assertions, and idempotency state |
| `core.portability.domain-neutral` | core | audit | error | synthetic non-SDLC module uses assertion/plan mechanics without importing SDLC module code or policy |
| `sdlc.snapshot.integrity` | module:sdlc | capture/audit | error | canonical digest/components verify or explicit incomplete state |
| `sdlc.snapshot.dirty-scope` | module:sdlc | write/query | error | dirty evidence never labeled base-commit proof |
| `sdlc.capture.recheck` | module:sdlc | capture | error | changed worktree candidate is recaptured or rejected, never mislabeled |
| `sdlc.git.identity` | module:sdlc | write/audit | error | commit projection uses repository authority/object format/full OID; ref observations never become identity anchors |
| `sdlc.execution.boundary` | module:sdlc | execute/audit | error | argv-only execution enforces timeout/output/redaction and distinguishes process state from persistence |
| `sdlc.execution.retry` | module:sdlc | audit | error | `executed but not recorded` retains retry artifact and retries ingestion without rerunning argv |
| `sdlc.run.snapshot-required` | module:sdlc | write | error | each run/review has exact snapshot |
| `sdlc.result.producer` | module:sdlc | write | error | result has exactly one producer |
| `sdlc.evidence.applicability` | module:sdlc | write/query | error | supports/contradicts has eligible exact chain |
| `sdlc.evidence.scope-outcome` | module:sdlc | write/query | error | asserted criterion/platform/config/artifact scope is exact; skipped/cancelled/error never support and failure contradicts only by scoped policy |
| `sdlc.evidence.verification-lineage` | module:sdlc | write/audit | error | immutable envelope is not rewritten; each verification derives from one envelope with verifier/tool/input/result provenance |
| `sdlc.evidence.stale` | module:sdlc | audit | warning | changed target/snapshot/review head reported |
| `sdlc.evidence.conflict` | module:sdlc | audit | warning | concurrent supporting/contradicting evidence exposed |
| `sdlc.evidence.unverified` | module:sdlc | audit | warning/error by gate | missing/invalid verification explicit |
| `sdlc.trace.unsupported-claim` | module:sdlc | audit | warning | requirement/decision claim lacks eligible evidence |
| `sdlc.trace.work-output` | module:sdlc | audit | warning | completed work lacks identifiable artifact/output |
| `sdlc.review.invalidated` | module:sdlc | audit | warning | approval/review snapshot no longer matches relevant head |
| `sdlc.review.finding-revalidation` | module:sdlc | write/gate/audit | error | stable finding identity, affected exact refs, owner/disposition, remediation link, and required revalidation are retained; replacement round is required when policy says so |
| `sdlc.gate.read-only` | module:sdlc | gate/audit | error | gate check returns deterministic allowed/blocked/warning reasons and exact refs without creating approval, completion, attestation, or evidence |
| `sdlc.gate.completion-policy` | module:sdlc | gate/audit | warning/error by gate | completion evaluates required artifacts, tests, exact-snapshot evidence, review, targeted clarifications, and scope partitions without inference |
| `sdlc.agent.authority` | module:sdlc | write/audit | error | agent/service cannot claim human/cryptographic authority |
| `sdlc.capture.secret-redaction` | module:sdlc | capture/audit | error | prohibited secret/raw environment material absent |
| `sdlc.clarification.integrity` | module:sdlc | write/audit | error | stable question IDs, truthful derived status, preserved answer/version history |
| `sdlc.clarification.open-required` | module:sdlc | gate/audit | warning/error by gate | open required questions and exact blocked gates/affected refs are visible |
| `sdlc.clarification.orphan` | module:sdlc | audit | warning | open request has no resolvable affected artifact or intended answerer |
| `sdlc.clarification.assumption` | module:sdlc | audit | warning | work proceeds with an unanswered non-required question but no explicit assumption |
| `sdlc.clarification.authority` | module:sdlc | write/audit | error | agent cannot record its own proposal/default as a user/human answer |
| `sdlc.clarification.links-transition` | module:sdlc | write/audit | error | `clarifies`/`resolvedBy` endpoints use allowed exact types; answer/cancel/reopen creates successor history without rewriting questions or answers |
| `sdlc.query.determinism` | module:sdlc | query/audit | error | trace/evidence/gate output has declared exact/current anchor resolution, stable ordering, bounds/cursor, policy version, and no semantic candidates |
| `sdlc.query.unavailable-material` | module:sdlc | query/audit | warning | missing, expired, deleted, or unsupported retained material remains ID-bearing with availability reason and never becomes verified or silently disappears |

Cross-namespace assertion creation remains disabled in Phase 2 even though qualified DTOs are retained for Phase 4 compatibility.

## Manifest and operator-proof traceability

Before a planned row becomes implemented, `scripts/test/audit-manifest.json` must map
its rule ID to an executable owner, fixture(s), and audit step ID. A fresh-process
operator audit must retain command invocation, JSON output/receipt, exact fixture and
definition/module versions, and teardown result. It must prove the named invariant and
its negative/recovery path; help/introspection coverage, command-file parity, JSONL
round trip, module catalog/upgrade behavior, and no fixture leakage remain independent
audit steps rather than inferred coverage. The 30 SDLC rows have satisfied this
requirement through `audit.sdlc-evidence`/`B12`; new rows must meet it before promotion.
