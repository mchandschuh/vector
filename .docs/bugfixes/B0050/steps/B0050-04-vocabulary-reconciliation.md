# B0050-04 — Reconcile feature and planning review vocabulary

## Status

Proven in commit `67d3968`. Feature policy/vocabulary/relationship tests pass 16/16;
strict definition audit and generated catalog freshness pass. Legacy feature boundary
compatibility, `contains` membership, and planning review scopes are documented and closed.

## Objective

Make the aggregate semantic boundaries explicit without reclassifying existing records:

- preserve legacy optional feature `productBoundary`, but reject it as product identity for new aggregate feature creation;
- document `product` as the product boundary and `feature` as its capability/slice;
- select `contains` for feature-to-requirement membership;
- retain `decomposes` only for explicit obligation decomposition;
- document requirement-owned nested invariants and exact traceability;
- expand `reviewOf` to planning review scopes, at minimum `feature`, `design-spec`, and `planned-commit`.

## Implementation boundary

- `modules/sdlc/vocabulary.md`;
- feature definition descriptions/examples or aggregate policy contract as appropriate;
- `modules/sdlc/schemas/definitions/relationships/sdlc-relationship-review-of.definition.json`;
- generated/catalog artifacts only if the repository contract requires them;
- focused schema/relationship/module tests.

No historical data migration or feature-to-product compatibility reader is allowed.

## Planned commit

`B0050-C4: Reconcile feature membership and planning review vocabulary`
