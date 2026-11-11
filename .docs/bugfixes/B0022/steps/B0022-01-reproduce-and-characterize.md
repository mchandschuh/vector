# B0022-01 — Reproduce and characterize descriptor admission regressions

## Contract

Reproduce the five P9-76 failed owners or retain exact current-run evidence when a focused owner is not safely runnable, identify the earliest shared defect boundary, and record the smallest repair design before changing runtime code.

## Affected evidence

- `audit.phase8-clarification-targets`
- `audit.phase8-agent-tools`
- `audit.sdlc-module`
- `audit.sdlc-evidence`
- `audit.phase9.p9-46-tool-descriptor-prompt-fragment-and-manifest-compatibility`

## Expected characterization

- P9-69 adds `sdlc.test-planner@1` and two descriptors.
- `sdlc.test-planner.propose@1` contains a result property named `executionEvidence` constrained to `const: false`.
- Generic descriptor admission rejects that field by name.
- Trusted module installation therefore fails before the SDLC operator audits can exercise their command surfaces.
- P8 exact-count assertions are stale and must be updated additively, not weakened.

## Required evidence

Focused audit output, source inspection, and current-task notes must identify expected versus actual behavior, command/environment, failure boundary, and teardown limitations. No repair is permitted in this step.

## Completion

## C1 evidence

- P9-46 strict owner reproduced `P9_46_I1` failure while its unsafe-fragment, selected-projection, and static-scope checks passed.
- Full-profile direct validator reproduction reproduced `AGENT_TOOL_FORBIDDEN_FIELD:sdlc.test-planner.propose@1:resultSchema.properties.executionEvidence`.
- P9-76's fresh provider-free and explicit-live aggregate logs provide current database-backed evidence for the P8 and SDLC owner failures and verified teardown.
- Direct focused database scripts were also attempted without connection flags and stopped at the explicit configuration guard; this limitation is retained rather than misreported as a product result.

## Completion

Proven for C1 after the reproduction evidence and repair design were recorded in the current-task dossier. Runtime repair begins only in B0022-02.