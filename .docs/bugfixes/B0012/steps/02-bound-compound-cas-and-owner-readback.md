# B0012-02 — Bound compound CAS retry and correct owner readback

## Scope

Rebuild the complete atomic mutation plan after a stale allocator CAS, validate the
product before allocator access, and correct the strict owner’s relationship readback
column. No partial plan retry or CAS relaxation is permitted.

## Outcome

Distinct concurrent atomic requests retry from fresh allocator state within the
persisted bounded retry budget. Missing/non-feature products fail as `PRODUCT_INVALID`
without opening a plan. The owner reads `relationships.relationship_type`.

## Evidence

- Focused atomic service tests cover whole-plan retry and product short-circuit.
- Fresh sourced P9-14 strict PostgreSQL owner must prove concurrency and all prior
  invariants.