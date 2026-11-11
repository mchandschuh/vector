# Phase 2 Schema Contracts

Runtime schemas remain authoritative under
`modules/sdlc/schemas/definitions/`. This document is the normative design
reference, not a second editable schema source. Every field needs a semantic
description, closed-object policy unless explicitly extensible, and audited
positive/negative examples.

## Promoted records
- `execution-run`: kind, source authority/idempotency key, invocation/actor,
  times, command/tool identity, completeness, and redacted external locators.
- `execution-result`: outcome, findings/counts, exit/signal, summary, raw
  artifact locator/digest/retention, and partial coverage.
- `review`: round/external identity, reviewer authority, disposition, findings,
  reviewed snapshot/head, and completeness.
- `evidence`: issuer/ingester, subject/scope, media type/locator/digest/signature,
  verification state/tool, retention, and redaction.
- `code-snapshot`: canonical digest/version, repository/Git components, selected
  dirty/config/toolchain/environment inputs, classification, and exclusions.
- `git-commit-projection`: repository authority/object format/full OID, tree,
  parents, author/committer, and supported signature verification.
- `ref-observation`: repository/ref kind/name, observed OID/time/source,
  movement classification, and completeness.
- `clarification-request`: status, requesting/intended-answer actors, stable
  questions, assumptions, and provenance.

## Clarification question example
```json
{
  "questionId": "q_auth_scope",
  "text": "Must merchant permissions apply across organizations?",
  "rationale": "The answer changes authorization boundaries and fixtures.",
  "required": true,
  "answerFormat": "single-choice",
  "choices": ["same-organization-only", "cross-organization"],
  "affectedRefs": [
    {"namespace": "payments", "logicalId": "req_permissions", "recordId": "rec_req_v2"}
  ],
  "blocksGates": ["design-approve", "implementation-start"],
  "state": "open"
}
```

Status is derived: all cancelled → `cancelled`; no open questions → `answered`;
mixed answered/open → `partially-answered`; otherwise `open`. Answer values
must match the declared format/choices and record actor/time. They cannot alter
question text or overwrite a prior answer.

## Relationship policies
Every promoted policy declares exact endpoint types, category, `storageMode`,
inverse label, module owner/version, cross-namespace posture,
duplicate/cardinality rules, and applicability policy where consequential.
Evidence/run/review/snapshot bindings document no automatic carry.

`clarifies` is direct from `clarification-request` to affected SDLC records.
`resolvedBy` is direct from the request to an explicitly allowed answer-bearing
decision, requirement, external reference, or record. Neither link alone means
all questions are answered; request payload status is authoritative.

## Schema promotion checklist

Before a schema or relationship policy is catalog-marked `phase-2-enabled`, its module
artifact must supply: a stable schema/policy ID and version; closed-object and unknown
field behavior; required/optional/nullability semantics; positive and negative fixture
examples; exact endpoint/cardinality/duplicate policy; actor/source authority fields;
redaction/retention fields where external material is referenced; and a migration or
upgrade compatibility disposition. The associated command help/introspection schema,
validator, audit-manifest owner, and module tests must all refer to that same artifact
version. A proposed definition may be documented, but it cannot be selected merely
because its logical type name appears in a command or example.

## Compatibility
Existing unowned generic records using promoted type strings are never upgraded
automatically. Upgrade reports classify them as `convertible`, `quarantined`,
or `left-generic`; explicit conversion preserves prior schema provenance.

### Reserved/generic conversion and quarantine plan

This is an **operator-selected migration plan**, not an effect of catalog loading,
schema registration, module installation, or normal reads. The module upgrade first
enumerates current records whose logical type is a newly selected Phase 2 type and
emits a deterministic report ordered by namespace, logical ID, and exact record
version. It does not write records, relationships, assertions, or schema provenance.

Each report row has exactly one disposition:

| Disposition | Criteria | Durable effect |
| --- | --- | --- |
| `convertible` | The operator supplied an exact source version, approved target schema definition/version, attributed actor/correlation, and a payload that validates under the target schema. | A separately approved atomic plan creates a successor version validated by the target schema; the source version remains immutable and its original (including absent) provenance is retained. |
| `quarantined` | The type is ambiguous, a source/target reference is unavailable, schema validation fails, required authority is absent, or exact evidence semantics cannot be established. | Create only a durable migration finding with reason codes and exact source/target references. The generic record remains readable and unchanged. |
| `left-generic` | The operator explicitly declines conversion, the record is outside the selected migration scope, or it has no sufficient authoritative source material. | Record a report disposition only; no new SDLC version or inferred ownership is created. |

The apply phase accepts only report rows still tied to the exact inspected record
version and exact target schema version. It rechecks validation inside one
`MutationPlanService` transaction and rejects stale rows, duplicate source-version
requests, and any mixed success/failure batch. A failed conversion leaves no successor
version, relationship, assertion, or receipt; quarantine findings are retained by the
separate report operation. Direct Phase 1 relationships are always `left-generic`
unless an explicit independent conversion plan proves their original provenance and
both endpoint versions; they are never inferred as asserted evidence.

The planned command family is `sdlc migration classify` (read/report only) followed by
`sdlc migration apply --report <exact-report-id>` (explicit write). It remains deferred
until the module lifecycle command item supplies actor authority, report persistence,
JSON/human envelopes, and atomic apply integration. Until then, the existing generic
schema revalidation report is the only durable quarantine mechanism and applies only
to records already validated by the candidate schema; it does not reclassify generic
records.