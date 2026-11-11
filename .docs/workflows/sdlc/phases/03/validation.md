# Phase 03 Validation Contract

## Generic validation order

For a transition, core applies validation in this order:

1. normalize namespace, exact base version, UTC times, closed action DTOs, and policy
   selectors;
2. lock record and incident temporal identities and construct the candidate successor
   and core transition plan;
3. validate interval ordering, definition provenance, carry-policy completeness, exact
   endpoint preservation, inherited/replacement lineage, correction **revision** lineage,
   and `never`;
4. validate existing generic relationship endpoint/cardinality/acyclic/storage and
   duplicate constraints against transaction-visible proposed state;
5. run applicable loaded-module validators in deterministic existing runner order;
6. persist record/segments/revisions/events/projection changes only if no error-level
   violation remains; otherwise roll back the complete unit of work.

Warnings never cause core to silently change a policy decision. A response includes
all warnings, policy sources, and a receipt; a module cannot use warning status to
smuggle a carried evidence relation into durable state.

## Core invariants and rejection controls

| ID | Core invariant | Error/recovery evidence |
| --- | --- | --- |
| `TEMP-CORE-01` | Every governing temporal relationship definition has a recognized carry policy after Phase 03 migration. | Reject missing/unknown policy; definition repair has no data mutation. |
| `TEMP-CORE-02` | A successor preserves immutable exact historical endpoints and only names new exact record versions explicitly chosen by the plan. | Reject logical-only/mismatched endpoint; read-after-rejection shows no segment. |
| `TEMP-CORE-03` | `never` cannot produce inherited/automatic successor state in any core write route. | Reject and prove no record/segment/event/projection mutation. |
| `TEMP-CORE-04` | Valid/transaction intervals are well-formed and transaction time is core-owned. | Reject reversed/caller-transaction time. |
| `TEMP-CORE-05` | Engineering evolution and correction preserve distinct valid/recorded histories. | Prior recorded-at cut returns unchanged prior belief. |
| `TEMP-CORE-06` | Module validators are read-only and can block but cannot alter core decisions or own a transaction. | Synthetic module rejection plus static context/boundary review. |
| `TEMP-CORE-07` | Rebuildable projection is derived from canonical segments and declares watermark/lag. | Canonical/projection mismatch report and deterministic rebuild proof. |
| `TEMP-CORE-08` | Transition is atomic under faults/concurrency; no partial successor/lifecycle event/current pointer remains. | Stage fault injection and concurrent writer state inspection. |
| `TEMP-CORE-09` | Import/export preserves temporal identity/order or rejects atomically. | JSONL round trip plus malformed temporal import read-after-rejection. |
| `TEMP-CORE-10` | Unknown-valid material never positively matches a valid-time cut or becomes a current projection member. | Known/unknown cut query with separately labelled opt-in indeterminate result. |
| `TEMP-CORE-11` | A correction/dispute compares the effective revision and appends the next revision only once. | Stale revision conflict and correction-chain query prove no lost recorded history. |
| `TEMP-CORE-12` | Watermark ordering is a core-issued namespace source sequence. | Non-lexical event IDs still produce correct lag/expected-watermark behavior. |
| `TEMP-CORE-13` | Every segment has an immutable exact definition record, canonical policy snapshot, and matching digest; historical replay does not resolve an active replacement policy. | Definition replacement, corrupt/missing digest rejection, and temporal JSONL round-trip prove the earlier decision stays intact. |
| `TEMP-CORE-14` | Every version-producing route is lifecycle-enabled in the same root unit of work or fails before successor persistence. | Static route inventory plus update/plan/direct/assertion/import integration and unsupported-route read-after-rejection checks. |
| `TEMP-CORE-15` | Database constraints plus transaction locking prevent overlapping effective transaction revisions and duplicate current projection identity. | Migration constraint inspection, concurrent-writer integration, and recovery query. |

## Module validation boundary

Modules may return violations for their definition-owned predicates, for example:

- an `implements` revalidation requires a human actor or updated artifact reference;
- a `validates` successor needs a revised test-design criterion;
- an explicit replacement needs a domain-required rationale reference; or
- a future domain policy disallows a pending state at a named lifecycle gate.

Modules do **not** choose a carry policy at runtime, mutate a plan, access repositories,
set bitemporal intervals, rebuild a projection, or convert a prior evidence assertion
to a new version. Module error codes accompany generic transition receipt context and
remain stable owner-specific reason codes.

The validation runner receives the captured policy source/digest and candidate plan as
immutable data so it can explain a domain violation. It must not resolve a replacement
policy itself or treat present module availability as permission to reinterpret an
already recorded segment.

## SDLC temporal rules

SDLC retains its Phase 02 applicability policy. The following become enforced generic
policy declarations plus module audit/validation checks:

1. exact run/result/review/evidence/snapshot relationships use `never`;
2. a dirty snapshot result remains bound to the original snapshot after any requirement
   or artifact successor is created;
3. `validates` is revalidated traceability design, never copied proof;
4. a pending `implements`/`validates` relation is disclosed in trace/audit output and
   not promoted to evidence eligibility; and
5. an explicitly authored successor evidence assertion undergoes the same Phase 02
   exact scope, authority, applicability, and read-after-rejection controls as a new
   assertion.

## Projection verification rule

`projection verify` compares the generic current set derived from canonical segments
at one named valid/recorded source watermark with stored projection rows. It reports
missing/unexpected/changed IDs and does not silently select whichever side happens to
be newer. Unknown-valid revisions do not enter the expected current set; an optional
indeterminate report lists them separately. A module audit can consume this report but
cannot declare an SDLC projection healthy when the generic namespace projection is
lagging or mismatched.

"Changed" compares segment ID, effective revision ID, state/support status, exact
endpoints, captured policy digest, and projection-definition/version identifier—not
only row count. This makes a replacement that accidentally projects an old revision or
new policy visible even when aggregate counts match.