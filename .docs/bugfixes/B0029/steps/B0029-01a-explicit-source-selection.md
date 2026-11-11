# B0029-01a — Explicit design and obligation source selection

## Required work

- Extend repository-scoped work-item materialization with optional exact current
  `designSpecRefs` and `obligationRefs` selections.
- Validate selected design sources as `design-spec` records and obligation sources as
  existing `planning-issue` records before mutation.
- Carry only those selected refs into the repository-bound target/context provider.
- Project bounded design-spec and obligation-source semantics without relationship traversal,
  implicit discovery, raw payload exposure, or authority expansion.

## Acceptance criteria

- A caller-supplied current design-spec and obligation source are persisted and rendered.
- Missing, stale, wrong-type, duplicate, namespace-mismatched, or over-bound selections fail
  closed before work-item mutation.
- Legacy work items without the optional arrays remain compatible.
- The read-tool schema exposes bounded optional source material while retaining proposal-only
  authority and the canonical `contextDigest` field.

## Planned commit

`B0029-C2a: Select explicit planner design and obligation sources`

## Status

Implementation and provider-free validation complete; 30 focused tests and the full module
unit suite (140 files/686 tests) pass; commit pending.