# Phase 03 Temporal Domain Model

## Canonical model

Vector has stable logical records, immutable record versions, canonical temporal
relationship segments, and append-managed temporal revisions. A segment stores immutable
relationship identity, exact endpoints, definition provenance, and relationship lineage;
its revisions store its state, support status, valid-time claim, and recorded-time
interval. Logical IDs remain navigation handles; they are never substituted for
historical endpoint identity.

The segment is the canonical state/history for both representations:

| Prior representation | Phase 03 canonical treatment | Compatibility surface |
| --- | --- | --- |
| Phase 1 direct governed relationship | Temporal segment with `representation: direct` and preserved relationship/provenance ID | Rebuildable current direct-edge projection |
| Phase 2 relationship assertion | Temporal segment with `representation: asserted`, preserving assertion ID, evidence refs, snapshot ref, actor, and exact endpoints | Assertion query/projected current relation |

No user or module edits a projection directly. A legacy direct edge is not silently
treated as a current assertion and is never fabricated as evidence.

## Captured policy provenance

Each segment captures `definitionLogicalId`, exact definition record/version, owner
module/version, canonical policy payload, and `policyDigest` when it is created. That
snapshot contains the selected carry policy and normalized dependency selectors. It is
not replaced when a definition is later installed, restored, disabled, or resolved from
a different default. A historical response exposes the captured source/digest; it may
also report current owner availability as a separate diagnostic.

This is stricter than keeping only a predicate name. The current definition resolver
chooses an active exact/default definition for new writes, while a temporal segment must
retain the policy that governed its recorded decision. A definition change therefore
affects only future segments and explicit future transitions; it cannot reinterpret
prior `never`, revalidation, or recompute history.

## Bitemporal semantics

| Axis | Meaning | Writer | Unknown handling |
| --- | --- | --- | --- |
| Valid time | When the record version or relationship applied in the modeled engineering world | Explicit core lifecycle input or evidence-backed migration rule | `kind: unknown` plus reason/provenance; never guessed from current pointer |
| Transaction time | When Vector stored/recorded that belief | Core clock only | Not unknown for newly written rows; migration seeds from known creation time |

Intervals are `[from, to)`: start inclusive, end exclusive. An absent `to` means open
on that axis. A row is never overwritten to revise an interval's past meaning; a
correction closes the prior revision's transaction interval and appends a correcting
temporal revision. A response labels a current read as `validAt: now`,
`recordedAt: latest`, not as a timeless fact. Unknown-valid revisions are not positive
members of a valid-time result; they may be reported separately as indeterminate context
with their migration/evidence provenance.

## Core carry-policy table

The following behaviors are generic platform semantics, regardless of which module (or
core default) owns the definition data.

| Policy | Core classification outcome on source/target version change | Core application | Never permitted |
| --- | --- | --- | --- |
| `always` | `continue-verified` unless an explicit close/replace/dispute action conflicts | Close/bound old valid segment; append successor with exact successor endpoint(s), `inherited-verified` | Blindly reuse old endpoint record IDs |
| `untilInvalidated` | Continue only when no explicit invalidation and configured dependency fields are unchanged; otherwise `close` | Append verified successor only for unaffected policy inputs | Treat an absent selector/evidence check as unaffected |
| `revalidate` | `continue-pending` unless a permitted explicit revalidation action supplies the required data | Append pending successor, `inherited-unverified`, or append authorized verified successor | Claim inherited proof/approval while pending |
| `recompute` | `recompute` | Preserve old segment; enqueue generic rebuild work and expose pending/stale projection status | Synthesize a successor relation from old data |
| `never` | `preserve-old-only` | Leave original exact segment historical; do not create a carry successor | Create an inherited successor through direct, assertion, plan, import, or module path |

An explicit newly authored relationship is separately governed by ordinary endpoint,
duplicate, definition, temporal, and domain validation. It has `supportStatus: direct`
and cannot claim an `inheritedFromSegmentId` merely because the same logical endpoints
were related previously.

## Lifecycle state and provenance

`active` and `pending-revalidation` may be visible in a current query according to
query policy; `pending-revalidation` is never proof eligible merely by visibility.
`closed`, `superseded`, `invalidated`, and `disputed` remain historically queryable.
Every state transition appends a core lifecycle event containing stable event ID,
segment/revision IDs, action, valid/transaction cuts, actor, correlation ID, reason
code, captured policy digest, and resulting projection watermark. The event is an
explanation of canonical change, not an alternate source of truth or a substitute for
the segment revision it describes.

| Operation | Valid-time result | Transaction-time result | Required lineage |
| --- | --- | --- | --- |
| Close/invalidate | Close old valid interval | Current knowledge remains open unless later corrected | lifecycle event |
| Carry successor | Bound old valid interval; create successor valid interval | Both recorded at transition time | `inheritedFromSegmentId` |
| Replace/supersede | Bound old valid interval; append replacement | Both recorded at transition time | `supersedesSegmentId` |
| Correct | Preserve/correct valid claim as supported | Close prior revision transaction interval; append revision | `correctedFromRevisionId` |
| Dispute | Policy-defined valid scope remains explicit | Append dispute state/revision; no deletion | lifecycle event/evidence provenance |

## Required generic invariants

1. Original source/target record IDs of a temporal segment never change.
2. A successor always names exact successor/current endpoints chosen by the core plan;
   core never points it at a logical ID alone.
3. Every plan decision identifies the governing definition version and reason code; the
   captured definition governs historical replay, while unavailable/incompatible policy
   is diagnosed and fails closed rather than silently substituted.
4. All proposed successor segments pass existing generic endpoint/cardinality/cycle/
   storage checks and applicable module validators before commit.
5. `never` cannot produce an inherited segment, including via mutation-plan execution,
   import, replay, or projection rebuild.
6. Corrections append information and preserve queries at prior recorded-time cuts.
7. A current projection is reproducible from canonical segments and does not create new
   canonical facts.
8. A historical decision is reproducible from its captured policy snapshot/digest;
   active-definition resolution is used only for a new proposed mutation.
9. A temporal mutation uses a deterministic lock order over namespace, logical record,
   incident segment, and projection identity so a competing source/target evolution
   either serializes or fails without partial history.

## Declarative SDLC policy mapping

SDLC remains owner of the predicate definitions, but it provides only data interpreted
by core. The table below is a reconciliation snapshot of the checked-in SDLC definition
artifacts, not a proposed reclassification and not a statement that the policies are
executable today. Catalog promotion must validate this snapshot (or document an approved
definition change) before Phase 03 activation.

| SDLC predicate family | Proposed declarative policy | Domain-specific selector/validation responsibility |
| --- | --- | --- |
| `contains`, `decomposes`, `references`, `tracks` | `untilInvalidated` | Module supplies affected dependency/scope JSON pointers where the predicate needs them |
| `addresses`, `clarifies`, `claimsToFulfill`, `constrains`, `dependsOn`, `implements`, `modifies`, `requires`, `resolvedBy`, `validates` | `revalidate` | Module declares acceptance/implementation fields and required revalidation authority |
| `similarTo` | `recompute` | Module declares authoritative producer/version constraints; core schedules work |
| `branchedFrom`, `causes`, `committedIn`, `contributesTo`, `contradicts`, `deployedAs`, `derivedFrom`, `evidencedBy`, `executedAgainst`, `executes`, `invalidatedBy`, `justifiedBy`, `mergedInto`, `produces`, `reviewOf`, `satisfies`, `supersedes`, `supports` | `never` | Module preserves Phase 02 exact snapshot/evidence/authority rules; core enforces no carry |

The distinction is deliberate: declaring that `supports` is `never` is module policy
data; enforcing it across every write route is core behavior.