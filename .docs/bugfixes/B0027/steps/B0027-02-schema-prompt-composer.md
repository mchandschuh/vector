# B0027-02 — Implement the selected-facade schema prompt renderer

## Objective

Add a transport-neutral renderer that turns the selected attempt manifest into a
deterministic, bounded model-facing schema contract.

## Required work

- Add a reusable renderer under `src/core/agentTools/`.
- Include selected operation IDs, provider aliases, descriptions, static fragments,
  documentation, mutability, request schemas, and result schemas.
- Include the generic facade-help request, success-result, and expected-failure schemas.
- Include the shared expected-failure schema for selected operation calls.
- Reject serialization or size failures rather than truncating schemas.
- Keep unselected descriptors inaccessible to the renderer.

## Acceptance criteria

- Exact nested schema keywords survive rendering, including `$defs`, `required`, enum,
  conditional branches, examples, and `additionalProperties`.
- Equivalent schemas render identically despite object insertion order.
- Oversized output throws a stable bounded error before Cline session creation.

## Planned commit

`B0027-C2: Render complete selected facade schemas for agents`

## Status

`proven`. C2 committed as `af15275`; the composer test file passed 4 tests and typecheck
passed before the later C3 wiring change.
