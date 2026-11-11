# B0029-01 — Planner digest contract and bounded source projection

## Required work

- Establish one agent-facing `contextDigest` mapping from the generic compiled context
  bundle's `inputDigest`.
- Update the test-planner facade result schema and host response consistently.
- Render bounded semantic material from exact selected requirement records.
- Preserve exact refs on every projected source and exclude arbitrary payload fields.

## Acceptance criteria

- No planner prompt or owner feedback contains `contextDigest: undefined`.
- The read-bounded-context result contains `contextDigest` matching the compiled bundle
  digest and no ambiguous `inputDigest` alias.
- The rendered context includes selected requirement acceptance criteria/invariants with
  exact source refs.
- Missing or invalid selected records still fail closed.

## Planned commit

`B0029-C2: Align planner context digest and bounded source material`

## Status

Implementation complete and proven at provider-free/unit/audit tiers. The separate fresh
provider-backed owner is tracked by B0029-02 and remains subject to proposal/receipt/teardown
gates.