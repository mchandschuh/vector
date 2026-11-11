# B0022-03 — Refresh additive P8 audit contracts

## Contract

Update P8 focused audits to represent the approved additive P9-69 test-planner profile and descriptors without changing P8 authority boundaries or negative controls.

## Required behavior

- Expect the seven SDLC profiles, including `sdlc.test-planner@1`.
- Expect the ten checked-in SDLC descriptors, including the two test-planner descriptors.
- Verify test-planner descriptors are read-only, closed, scoped, denied-authority, and digest-valid.
- Retain unavailable-profile, forbidden-field, module-identity, source-integrity, and executor-factory rejection tests.

## Affected artifacts

- `scripts/test/phase8_clarification_targets_test.js`
- `scripts/test/phase8_agent_tool_definitions_test.js`
- related Phase 08 status evidence only after fresh proof

## Required evidence

Static and unit evidence is proven for the additive changes. Strict focused P8 PostgreSQL audits, including teardown/absence, remain required before this step is complete.