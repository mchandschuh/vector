# Phase 03 Decision Register

P3-D1 through P3-D9 were adopted by [D10](../../../../decisions.md#d10--phase-3-temporal-correctness-is-generic-bitemporal-and-fail-closed)
on 2026-08-04. Runtime behavior remains pending until its owning Phase 03 item has
implemented and proven the relevant contract.

## Adoption rule

The interfaces in this package describe the intended core boundary, not a license to
change existing Phase 02 behavior. Every adopted decision must preserve the Phase 02
exact-reference and append-only evidence guarantees and must be reviewed against the
actual public contracts before code is written.

## P3-D1 — Carry-forward execution is generic core behavior

- **Decision:** Core owns the complete five-policy transition engine, policy selection,
  changed-field matching, atomic successor/closure application, and transition receipt.
  A relationship definition is declarative data; its owner may set `carryPolicy` and
  typed dependency selectors but cannot supply an executable carry callback.
- **Rationale:** Carry policy already exists in the core definition contract. Executing
  it in a module would give different modules divergent atomicity, interval, rollback,
  and `never` enforcement and would let a module bypass generic history.
- **Required evidence:** synthetic-module conformance test for all five policies;
  static scan proving no SDLC/module switch in production core.

## P3-D2 — One canonical temporal relationship representation

- **Decision:** Phase 03 adds a generic canonical temporal relationship segment for
  both Phase 1 direct relationships and Phase 2 relationship assertions. Existing
  direct edges become rebuildable current/compatibility projections; Phase 2 assertion
  identity and exact endpoint provenance remain preserved in their canonical segment.
- **Rationale:** Two lifecycle engines would diverge. One generic segment model permits
  a common transition, historical query, direct-edge compatibility, and rebuild path.
- **Required evidence:** migration dual-read parity and a rebuild fixture containing
  both legacy-direct and asserted predicates.

## P3-D3 — Bitemporal meanings are explicit and non-interchangeable

- **Decision:** `validFrom`/`validTo` describe modeled engineering-world applicability;
  `txFrom`/`txTo` describe when Vector recorded that belief. Unknown valid time is a
  typed explicit state with provenance, not inferred from insertion time. Transaction
  time is core-clock assigned and never caller-authoritative. A row with unknown valid
  time never positively matches an explicit valid-time cut; a query may return it only
  in an explicitly labelled indeterminate collection.
- **Rationale:** A retrospective correction must preserve what Vector was believed to
  know before correction while allowing the corrected model of earlier engineering time.
- **Required evidence:** gold query at the same valid time before and after correction
  recorded time; invalid interval/malformed-time rejection test.

## P3-D4 — Engineering change and knowledge correction have distinct append paths

- **Decision:** An engineering change closes or bounds a valid interval and may append
  a successor segment. A correction closes the superseded temporal revision's
  transaction interval and appends a correcting revision with immutable correction
  lineage. Neither overwrites endpoint versions, assertion contents, or historical
  receipts.
- **Required evidence:** correction/revision chain integration test and forensic query
  proving old recorded belief remains visible at a prior `--recorded-at` cut.

## P3-D5 — Current projections are disposable and watermark-explicit

- **Decision:** Current direct-edge/assertion projections are derived core state. Every
  read identifies its source watermark and consistency mode; a canonical temporal read
  may bypass a stale projection. A watermark is a core-assigned, monotonically ordered
  namespace source sequence (with an optional event ID for display), never a comparison
  of opaque IDs. Rebuild and verification are generic core operations. Initial Phase 03
  local lifecycle writes update the affected projection synchronously in the same
  transaction; import and rebuild jobs may use durable asynchronous catch-up work only
  while their receipts and audits disclose the pending source sequence.
- **Required evidence:** fault/lag/rebuild operator fixture and canonical-versus-
  projection equivalence check at the same watermark.

## P3-D6 — `never` is a core safety rule, not a convention

- **Decision:** Core rejects any automatically generated successor for a `never`
  definition. The definition may still accept a separately authored, newly validated
  direct assertion where its normal policy allows it; it must never be represented as
  inherited/carry-forward provenance.
- **Required evidence:** generic mutation rejection/read-after-rejection test and SDLC
  fixture covering supports, contradicts, executes, executedAgainst, review, and
  snapshot-bound evidence.

## P3-D7 — Segment identity and temporal revision identity remain distinct

- **Decision:** A canonical relationship segment is immutable identity/provenance:
  representation, exact endpoints, captured definition source, assertion identity where
  applicable, and successor/replacement lineage. Its time-varying state, support status,
  valid-time claim, and transaction-time interval belong to append-managed temporal
  revisions. A correction closes the prior revision's transaction interval and appends a
  new revision linked by `correctedFromRevisionId`; it does not create a second segment
  with the same relationship identity or rewrite the original segment.
- **Rationale:** Conflating a segment ID with a correction revision makes optimistic
  correction, historical recorded-time reads, and projection hashing ambiguous. The same
  separation applies to record-version temporal interpretation, so a correction never
  overwrites a record payload or its previously recorded temporal claim.
- **Required evidence:** segment/revision correction-chain integration, stale revision
  conflict rejection, and same-valid-cut/before-after-recorded-cut gold query.

## P3-D8 — Historical policy provenance is immutable and self-contained

- **Decision:** At segment creation, core captures the selected definition's exact
  definition record/version, owner identity, canonical policy payload (including carry
  policy/selectors), and a canonical payload digest. Historical classification and
  explanation use that captured material, not whatever definition happens to be active
  for the predicate later. Core may check that a current owner is available before a
  *new* transition, but an unavailable or superseded owner cannot silently rewrite an
  already recorded policy decision.
- **Rationale:** The current definition resolver intentionally selects the active exact,
  namespace-default, or core-default policy. Re-resolving it during temporal replay
  would make old history depend on later catalog changes and violate Phase 02's exact
  definition provenance.
- **Required evidence:** definition-change fixture showing old/new segments retain
  their respective policy snapshots and digests; JSONL round trip; historical query and
  audit output that name the captured source without requiring active-policy fallback.

## P3-D9 — Temporal enablement is route-complete or fail-closed

- **Decision:** A route that can create a record version or governed relationship is
  temporal-enabled only after it delegates to the core lifecycle boundary in the same
  root unit of work. Before then it must reject an attempted temporal operation rather
  than write a successor with unexamined incident relationships. The inventory includes
  public record update, core mutation-plan composition, direct and asserted relationship
  mutation, JSONL import/replay, schema/internal successor paths, and future command
  façades.
- **Rationale:** The present implementation has separate composition seams for those
  operations. Enabling only the CLI update command would leave bypasses that undermine
  `never`, atomicity, and projection watermark truthfulness.
- **Required evidence:** static route inventory plus an integration test for every
  version-producing route; negative fail-closed proof for each unsupported route; one
  root-transaction receipt showing record, temporal segments, events, and projection
  state agree.

## Open operational questions

1. Whether temporal history receives retention/compaction after a measured usage
   interval. Any compaction must preserve all supported `--recorded-at` semantics.
2. Which declarative selector grammar is safe enough for stable field-diff matching.
   It must remain data, be schema-validated, and have no arbitrary expression runtime.
3. Whether the existing migration installer can validate PostgreSQL range/exclusion
   constraints in every supported deployment, or needs equivalent portable endpoint
   checks plus a separately documented concurrency proof.