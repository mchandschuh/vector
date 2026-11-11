# Phase 03 Migration and Compatibility Plan

## Rules

1. Add new numbered migrations after `022_mutation_plan_idempotency.sql`; never alter,
   reorder, or reuse an applied migration.
2. PostgreSQL and JSONL migration inventories advance together only after export/import
   supports every new canonical field and rejects malformed temporal input atomically.
3. The installer replays under its existing advisory lock. Each migration is safe on a
   fresh database and has an explicit existing-data/backfill posture.
4. No migration guesses valid time from a current pointer, branch name, or row order.
   It records known provenance or `unknown` honestly.

## Ordered migration slices

| Slice | Additive work | Required compatibility/evidence |
| --- | --- | --- |
| 023 — common temporal primitives | UTC validation/check helpers, temporal state/support enums or check constraints, append-managed record-version temporal-revision table | replay/catalog test; invalid interval/check rejection |
| 024 — canonical segments/events | immutable temporal relationship segment with captured definition-record/policy snapshot digest, segment-revision, lifecycle-event (including core source sequence), and projection-work/watermark tables; FKs/indexes | phase-1 direct + phase-2 assertion identity backfill fixture; policy snapshot digest verification |
| 025 — historical/projection indexes | cut/incident/lineage/current and projection catch-up indexes | explain-plan baseline and query determinism tests |
| 026 — compatibility projection | current direct/assertion projections or projection metadata needed for dual-read | dual-read equality at same watermark; rollback leaves canonical history intact |
| 027 — JSONL temporal transfer | deterministic temporal record/segment/event ordering and import validation | round trip, invalid import non-persistence, replay inventory test |

Final numbers are placeholders until the first implementation slice reserves them. The
implementation TODO must replace them only by appending actual migration files.

## Backfill rules

| Existing data | Transaction time | Valid time | Canonical segment action |
| --- | --- | --- | --- |
| Existing record version | `txFrom = created_at`; open `txTo` for latest known row | `known` only when a trustworthy stored effective timestamp exists; otherwise `unknown` with `legacy-no-valid-time` | Preserve record/version ID and prior lineage |
| Phase 1 direct relationship | `txFrom = created_at` | `unknown` unless independently evidenced | Create `representation: direct` segment preserving relationship ID and exact endpoint-resolution status |
| Phase 2 assertion | `txFrom = created_at` | `unknown` by default; snapshot/run observed time is evidence but not an automatic relation-valid time | Create `representation: asserted` segment preserving assertion ID, exact endpoints, evidence/snapshot refs, actor, definition provenance |
| Current projection row | Migration time only as projection build metadata | Not applicable | Rebuild from canonical backfilled segments; never promote it to canonical source |

Legacy unresolved endpoint provenance stays unresolved and visibly qualified. A
backfill cannot invent an exact version ID solely because a logical record currently
has one.

If an active historical definition record can be located, backfill captures its exact
record/version and canonical policy digest. If it cannot, the segment is imported as
historical/indeterminate policy provenance with a migration reason and is excluded from
automatic future carry until explicitly repaired. A backfill must never substitute a
currently active default and then describe it as the legacy policy.

## Dual-read and cutover

1. **Write canonical plus compatibility projection.** New Phase 03 lifecycle writes
   create canonical segment/revision data and update the corresponding projection inside
   the selected consistency boundary. They do not synthesize a new immutable Phase 02
   assertion row merely to populate a compatibility view.
2. **Compare.** For a generated fixture and sampled persisted namespaces, execute
   legacy current read and temporal current projection read at the same watermark.
   Differences are structured findings, not silently normalized.
3. **Expose both during migration.** Generic query receipts state legacy/temporal source
   and watermark. Module views use generic read façades and must not query tables.
4. **Cut over current reads only after parity.** Replace generic core current-read
   internals, preserving public output compatibility where possible. Keep forensic
   canonical reads and projection verification.
5. **Retire only by a later migration.** Legacy projection/storage removal requires a
   separately approved retention/export/import migration and a documented rollback
   posture. It is not part of the initial Phase 03 implementation claim.

The dual-read comparator uses the same named source sequence, valid/recorded cut,
state-eligibility rules, ordering, and pagination bounds on both paths. It reports
missing, unexpected, and changed segment/revision IDs with policy-digest differences;
equal row counts alone do not establish parity.

## Failure and rollback posture

DDL migration failure leaves the prior numbered schema active; no partial migration is
marked applied. A failed backfill transaction rolls back its batch and records no false
watermark. A projection build failure preserves canonical segments and marks the
projection stale/failed with a recovery receipt. Operators rebuild from canonical
history; they never restore correctness by editing a projection row.

## JSONL ordering

Temporal transfer is deterministic:

```text
records/version history → record temporal revisions → installed modules → definitions
→ relationship assertions → assertion evidence refs → canonical temporal segments
→ temporal segment revisions → lifecycle events → projection metadata
```

Import validates referenced record/version/definition identities before segment
insertion and validates an asserted segment's assertion/evidence references before it is
accepted. It rejects a successor with missing lineage, a revision with a missing or
cyclic correction predecessor, an invalid interval, a `never`-policy inherited segment,
or a projection record that contradicts canonical history. Projection data may be rebuilt
rather than trusted when import policy chooses canonical-only transfer.

The implementation reserves a new JSONL header format/version rather than accepting
temporal entries under the current Phase 02 header. It defines whether a Phase 02 reader
rejects the new format or preserves it as opaque unsupported input, and tests both
directions. Import prevalidates all lines before its single write transaction, then
inserts in dependency order; it does not accept a partial prefix and rely on rollback
to diagnose a malformed later line.