# Phase 03 Temporal Data Flows

## 1. Core record-version transition

```text
generic update / core mutation plan
  → acquire namespace → logical-record → incident-segment → projection locks in total order
  → resolve current exact record version and active definitions for new work
  → validate/normalize requested valid-time input and content/schema
  → compute structured changed-field set in core
  → create candidate successor record version (not committed)
  → load incident canonical temporal segments, captured policy snapshots, and effective revisions
  → core classifies each segment from captured policy + selectors + explicit actions
  → build immutable transition plan and candidate successor/closure/projection work
  → generic endpoint/cardinality/cycle/temporal validation
  → module read-only validators inspect candidate plan and transaction view
  → any error: rollback every candidate record/segment/event/projection change
  → append record/segment temporal revisions and lifecycle events; persist record + approved transition segments
  → advance compatible current projection/watermark or record durable catch-up work
  → commit one core-owned unit of work
  → return plan/receipt with policy sources, decisions, exact IDs, and watermark
```

The core service is the only route that may apply a carry decision. Existing generic
`update`, mutation-plan record updates, import, schema-owned updates, and future module
convenience commands must delegate through it. A module may request an explicit action
in a closed DTO, but it cannot write a temporal segment itself.

The route inventory is a release gate, not an aspirational list. A route remains
disabled for temporal mutation until its core adapter participates in the same root
transaction and produces the same plan/receipt shape. Calling the active definition
resolver is valid while planning a new segment; replaying an existing segment instead
loads its captured definition record/policy digest so a later catalog change cannot
alter the earlier decision.

## 2. Generic carry classification

```text
for each incident segment at the selected current cut:
   load immutable captured definition record + canonical policy snapshot
   verify snapshot digest and read carryPolicy/dependency selectors
  determine whether changed fields affect the relevant endpoint
  check explicit close/replace/dispute/revalidate action

  always            → continue-verified unless explicit action overrides
  untilInvalidated  → continue-verified only if unaffected and not invalidated
  revalidate        → continue-pending unless qualifying explicit revalidation exists
  recompute         → preserve old segment + create generic projection work
  never             → preserve old segment only
```

Every output includes a stable reason code, such as `CARRY_NEVER_EXACT_SCOPE`,
`CARRY_REVALIDATE_DEPENDENCY_CHANGED`, or `CARRY_UNTIL_INVALIDATED_UNCHANGED`. A
reason code explains a deterministic core decision; it does not conceal a domain
judgment behind a module callback.

## 3. Engineering change versus correction

### Engineering change

```text
new engineering version effective at V
  → append successor record/segment with txFrom = core now
  → bound predecessor validTo = V when policy/action requires it
  → preserve predecessor transaction interval as current knowledge
  → project current graph at resulting watermark
```

### Retrospective correction

```text
authorized correction says a prior recorded temporal claim was wrong/incomplete
  → lock canonical segment/revision identity
  → close prior revision txTo = core now
  → append correcting revision with corrected valid-time meaning and correctedFromRevisionId
  → preserve prior revision for recorded-at cuts before the correction
  → rebuild/advance affected projections and return both correction + watermark receipt
```

Correction cannot edit an assertion's source/target/evidence/snapshot provenance in
place. If a different relationship is needed, it is a new segment/replacement with
explicit lineage; correction metadata describes why the earlier recorded belief changed.
The correction compares `--if-revision` to the effective revision after acquiring the
same lock order as an engineering transition. It does not use a segment ID alone as a
compare-and-set token, because several recorded-time revisions can legitimately belong
to one immutable segment.

## 4. Projection rebuild and forensic read

```text
rebuild request
  → acquire namespace/projection rebuild lock
  → select canonical segment/revision history through requested core source sequence
  → compute current set using generic valid/transaction filters
  → write replacement projection rows and watermark atomically per rebuild unit
  → verify counts, identities, and segment hashes against canonical expected set
  → emit success/failure report; stale/failed projection remains explicitly marked

forensic query --consistency canonical
  → bypass current projection
  → filter canonical records/segments at resolved valid/recorded cut
  → return exact rows + core-ordered source watermark
```

Rebuild work is generic. A module may offer a convenience display or audit a pending
domain policy, but it may not rebuild only selected SDLC predicates while declaring the
namespace projection healthy.

An explicit `validAt` query selects only known-valid revisions whose intervals contain
the cut. Unknown-valid legacy revisions may be emitted in a separately labelled
indeterminate collection when requested, with reason/provenance, but are never silently
merged into matching current or historical rows.

## 5. Failure recovery

| Failure | Required result | Recovery |
| --- | --- | --- |
| Version conflict/lock race | No candidate segment/event/current-pointer change persists | Return generic concurrency conflict; retry complete request from latest state |
| Invalid policy/selector/interval | No successor is created | Correct definition or request; run dry-run transition preview |
| Module validator rejects candidate | Entire record update and lifecycle plan rolls back | Return stable module violation; user changes explicit action/evidence/authority |
| Projection update failure in synchronous mode | Entire lifecycle transaction rolls back | Repair projection capability then retry; no committed hidden canonical change |
| Projection worker failure in permitted asynchronous mode | Canonical history remains committed, projection reports stale/failed watermark | Run generic rebuild; canonical query remains available |
| Imported temporal inconsistency | Import transaction rolls back and fixture remains unchanged | Correct source JSONL; rerun import |
| Captured policy snapshot/digest missing or mismatched | No temporal segment is accepted or replayed as verified | Quarantine/repair the transfer or migration input; never fall back to today's active definition |

## 6. Ordering of external effects

Phase 03 transitions are durable core operations. Git capture, test execution, model
calls, and external evidence verification remain external effects under Phase 02 rules.
Their resulting exact observations can be ingested as new facts, but no external effect
may be retried or treated as carried merely because temporal projection work reruns.