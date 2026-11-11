# Phase 2 Validation Model

## Sequence
1. Normalize/validate command input and module JSON Schemas.
2. Capture/parse external candidate read-only; canonicalize/redact/verify.
3. Resolve every logical and exact version ref and governing definition.
4. Build deterministic mutation plan and dry-run preview.
5. Open one core transaction; lock idempotency identities; materialize candidates.
6. Run generic assertion checks then selected SDLC validators against transaction-visible proposed state.
7. Commit one receipt or roll back all durable state.

## Generic core checks
- exact endpoint records belong to declared logical records/namespaces;
- definition exists, is active, and owner module/version is available;
- predicate/category/storage mode permits asserted storage;
- confidence range, actor/provenance, snapshot/evidence refs and metadata shape;
- duplicate/idempotency conflicts and deterministic lock order;
- no public protected-lineage assertion authoring;
- no module transaction/SQL access.

## SDLC checks
- run has exactly one snapshot and at least one executed test/script/tool version;
- result has exactly one producing run and valid immutable execution-outcome/diagnostic
  shape; review findings/disposition are embedded in `review`, while separately ingested
  review evidence has exactly one review producer;
- snapshot canonical digest and clean/dirty classification agree with manifest;
- supports/contradicts source is an eligible result/evidence chain and target is an exact allowed claim version;
- skipped/cancelled/error cannot support; failures may contradict only with explicit scoped policy;
- review disposition applies only to its snapshot; changed head/ref is stale;
- committedIn requires exact commit projection and artifact locator evidence;
- required environment/config completeness by execution kind;
- actor/issuer/verification authority is never escalated.
- evidence envelope identity is immutable; every verification observation has exactly
  one envelope `derivedFrom` reference, complete verifier/tool/input/result provenance,
  and cannot rewrite claimed material or a prior verification result;
- clarification requests have unique stable question IDs, non-empty rationale and
  affected refs for required questions, valid choice/default contracts, truthful status
  derived from question states, and no answer actor/value fabrication;
- answering references existing question IDs, preserves unanswered questions and prior
  versions, records answering actor, and cannot rewrite question wording;
- `clarifies`/`resolvedBy` endpoints use allowed SDLC types and exact captured versions.

## Lifecycle gates
Draft/planning commands return warnings for missing test design/output/evidence. Explicit `complete`, `approve`, or attestation/proof operations may block transactionally according to module policy. A convenience command cannot bypass the same validators used by generic record/assertion writes.

Open required clarification questions block only the gates listed in their payload.
Gate evaluation resolves the current clarification-request version and reports every
blocking request/question ID. Ordinary add/update/plan operations remain available;
there is no global “all questions answered” constraint. Cancelled questions satisfy a
gate only when cancellation actor/authority is permitted by module policy.

## Applicability and conflicts
Contradictory assertions coexist and are reported. Phase 2 does not close or correct assertions; `invalidatedBy` is another immutable assertion. Query-time applicability always explains state/reasons and exact refs. Currentness alone cannot transform evidence to a newer version.

## Failure safety
Every rejected plan proves read-after-rejection non-persistence. Capture/execution subprocess failures are redacted and produce no durable run unless the caller explicitly ingests a failed/error observation. If an external command ran but DB persistence failed, output clearly separates those facts.

## Capability and validator result contract

Before a Phase 2 command builds a candidate, the registry confirms its command
introspection schema and every referenced definition/policy owner is installed,
active, and `phase-2-enabled`. A missing or incompatible capability stops the
dependent operation before durable planning; it does not fall back to an ungoverned
generic write or fabricate a receipt. Every rejected validator result returns the
generic error family, stable module reason code, affected exact refs when known, safe
redacted diagnostic, whether an external effect occurred, and a prescribed recovery
(`correct-input`, `recapture`, `retry-ingest`, `successor-observation`, or
`request-clarification`).
