# Phase 2 Evidence and Applicability Model

## Evidence chain
A proof-eligible statement requires an auditable chain:

`test/script version --executes← run --executedAgainst→ snapshot`  
`run --produces→ result --supports|contradicts→ exact requirement/decision version`

The direct Phase 1 `validates` edge documents design intent only. It may help select candidate requirements but cannot create `supports` automatically.

## Applicability states
| State | Meaning |
|---|---|
| `eligible` | Exact subjects, snapshot, outcome, source policy, and required verification agree; may be described as evidence |
| `associated` | Relevant traceability exists, but proof preconditions are incomplete |
| `stale` | Previously relevant evidence targets a non-current record/snapshot or reviewed head changed |
| `inapplicable` | Snapshot/subject/version/scope conflicts with the requested claim |
| `unverifiable` | Required snapshot inputs, digest, signature, source, or policy data are missing/invalid |

Applicability is calculated on query/audit and recorded in receipts, not cached as timeless truth. Phase 3 owns temporal lifecycle and current projections.

## Proof rules
1. A result applies only to the exact snapshot and exact test/tool version executed.
2. A dirty snapshot is evidence for that snapshot, never for its base commit alone.
3. A review approval is stale/inapplicable after the reviewed snapshot changes unless a new review is ingested.
4. Reruns append; prior failures/passes remain historical observations.
5. Skipped/cancelled/error outcomes do not support a behavioral claim.
6. A passing run does not automatically support every requirement linked by `validates`; an explicit scoped assertion and policy decision are required.
7. Contradictory evidence may coexist. Phase 2 reports conflict and retains both; adjudication/correction lifecycle is Phase 3.
8. Missing environment/configuration inputs lower applicability to `associated` or `unverifiable` according to module policy.

## Evidence scope
An assertion may qualify scope with requirement criterion IDs, test selectors, platform/config profile, artifact locators, repository OIDs, and declared coverage. Partial evidence must never be presented as full fulfillment. Large raw logs stay external by default; store locator, digest, media type, retention/availability, excerpt/summary, and redaction state.

## Deterministic applicability decision

For one requested exact claim version and selected snapshot scope, the evaluator must
return its state from the following ordered checks and preserve every failed check as a
machine-readable reason:

1. Resolve the explicit source run/result/evidence and every exact endpoint; absent or
   unavailable required material is `unverifiable`.
2. Compare claim, criterion, test/tool, selector, snapshot, artifact/OID, and
   platform/configuration partitions; a mismatch is `inapplicable`, while an omitted
   required partition is `associated` or `unverifiable` by policy.
3. Apply outcome and source-authority policy; skipped/cancelled/error never support,
   and a failed result contradicts only when its declared scope allows it.
4. Apply envelope/verification policy separately from issuer and ingester identity;
   invalid or unsupported verification cannot become `eligible`.
5. Compare the requested exact subject/snapshot/review head to its selected current
   context only after scope evaluation; a changed relevant version or head yields
   `stale` without rewriting the historical observation.

Only if every required check succeeds is the result `eligible`. The JSON result retains
the requested scope, resolved exact refs, policy/module version, ordered reason codes,
and any conflicting evidence IDs. It must never turn a more recent current pointer into
an implicit carry-forward claim.

## Trust and verification
Evidence records distinguish issuer from ingester, claimed digest/signature from verified state, verification tool/version, and authority. An immutable `kind: envelope` record stores the supplied material; an immutable `kind: verification` record `derivedFrom` that exact envelope and states one verifier/tool/input/result observation. Verification never rewrites the envelope. Phase 2 can verify supported digest/signature formats through module adapters; unsupported formats remain explicit, not failed or trusted by default.

## Query/report contract
Every evidence answer includes assertion ID, exact endpoint record IDs, snapshot ID/digest, run/result IDs, outcome, applicability state/reasons, authority/verification, and whether the relationship is explicit or merely a candidate association. Human output may summarize but must retain IDs and never omit stale/unverifiable warnings.
