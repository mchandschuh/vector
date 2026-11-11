# B0008-01 — Design compatible feature product-boundary contract

## Status

Proven in commit `42f5b4d` after the design review and post-commit scope verification.
This step is design/reconciliation only and does not claim schema runtime evidence.

## Objective

Freeze the smallest compatible `feature` evolution that satisfies P9-04-I1 without
introducing a new logical type or treating narrative/open extension content as proof.

## Design work

The step must decide and document:

- exact structured fields for intended users, desired outcome, v1 inclusions, explicit
  exclusions, authority, and repository disposition;
- whether each field is scalar, closed array, structured object, actor reference, or
  exact repository/branch disposition object;
- unbound/repo-less versus exact repository-bound states;
- whether fields are optional for legacy feature records and required only for the
  product-boundary readiness contract;
- authority/provenance semantics and successor/version behavior;
- positive examples and negative examples for missing/invalid/unknown data;
- compatibility with existing `feature` payloads, P8 `input-product`/`input-scope`,
  `contains`, `decomposes`, and `untilInvalidated` carry policy;
- whether no relationship-definition change is required.

## Approved C1 contract

Use an optional `payload.productBoundary` object so legacy `feature` records remain valid.
The object is closed and contains these schema-addressable fields:

- `intendedUsers`: non-empty array of closed entries with stable `id` and non-empty
  `description`;
- `desiredOutcome`: closed object with non-empty `statement` and non-empty
  `observableResult`;
- `v1Inclusions`: non-empty array of closed entries with stable `id` and non-empty
  `description`;
- `explicitExclusions`: array of closed entries with stable `id` and non-empty
  `description`;
- `authority`: existing `actorRef` for the authority accountable for the boundary;
- `repositoryDisposition`: closed object with `state` enum `unbound` or `bound`.

`unbound` represents deterministic repo-less discovery and rejects repository/branch
fields. `bound` requires an exact repository reference and non-empty branch. The product
boundary itself remains a logical `feature` identity with immutable record versions;
repository disposition does not register a Workflow target or make work dispatchable.

The fields are optional at the legacy feature envelope level for backward compatibility.
P9-04 readiness/audit must require the complete `productBoundary` object for new product-
boundary records. `contains` and `decomposes` remain unchanged because their existing
feature endpoints and `untilInvalidated` carry policy are compatible.

Schema authoring requirements for C2: Draft 2020-12, property descriptions, positive
examples for unbound and bound branches, and negative examples for invalid branch
combinations, missing required branch fields, empty arrays, and unknown properties.

The preferred outcome is a backward-compatible optional structured extension within the
existing `feature` schema. A new logical type is an explicit fallback only if the design
proves feature evolution cannot preserve existing semantics and an owner-approved
decision exists. Do not write schema/code under this step unless the design contract is
first recorded in the current-task dossier.

## Affected artifacts

- B0008 README and B0008-01 design record;
- `.docs/current-task/{todo,notes,review}.md`;
- P9-D01/runtime-reuse references only if the approved design changes their status.

## Dependencies

- P9-04 blocker `0ffb31a`;
- P9-03 product-intention decision `ddf7cca`;
- feature schema/catalog and relationship definitions;
- schemas and domain-module skills.

## Validation and evidence

- Requirements/architecture review against P9-04-I1/I2/I3 and UC-02–UC-05, UC-08,
  UC-38, UC-49.
- Inspect P8 feature usage and verify legacy payload compatibility assumptions.
- Verify no schema, source, SQL, migration, or runtime files changed.
- `git diff --check` and scoped status/diff review.

Evidence tier: documentation/architecture review and manual source inspection. This step
does not prove schema runtime behavior.

## Planned commit

```text
B0008-01: Design compatible feature product-boundary contract
```

Commit status is `proven`; C2 may begin.

## Stop conditions

Stop B0008 as blocked if compatible feature evolution is not sufficient and no approved
new logical-type decision exists. Do not guess a new representation to keep the sequence
moving.