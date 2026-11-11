# B0024-02 — Add descriptor documentation and manifest projection

## Objective

Make the trusted descriptor the source of truth for operation documentation and carry
that bounded projection into an attempt manifest without leaking unselected tools.

## Required work

- Add versioned summary, usage, selection guidance, and related-operation metadata.
- Require descriptions for request-schema parameters and nested object properties that
  are exposed to the model.
- Validate bounds, secret/authority safety, related-operation identity, and digest
  coverage.
- Add complete descriptions to the SDLC descriptors used by P9-76.
- Preserve the metadata through selected manifest projection.

## Acceptance criteria

- Valid descriptors admit complete documentation and digest verification.
- Missing parameter descriptions, unsafe documentation, invalid related operations, and
  altered metadata fail closed.
- Unselected operation documentation is absent from the manifest projection.

## Planned commit

`B0024-C2 — Add trusted agent operation documentation`

## Implementation evidence

- `AgentToolDefinition` now carries versioned bounded documentation with summary,
  usages, selection guidance, and related operation IDs.
- Trusted admission validates documentation bounds/safety, related-operation identity,
  and recursive request-schema parameter descriptions; documentation is covered by the
  existing descriptor digest.
- Selected workflow manifests preserve only selected descriptors and carry immutable
  documentation projections; related IDs do not grant invocation or disclose unselected
  operation metadata.
- SDLC descriptors receive documented request fields, default bounded operation
  documentation, and explicit test-planner context/proposal guidance.

## Validation

- `node --check modules/sdlc/src/AgentToolDefinitions.mjs` — passed.
- `npm test -- --run tests/unit/modules/AgentToolDefinitions.test.ts tests/unit/workflow/WorkflowAttemptManifestService.test.ts --reporter=dot` — 20 tests passed.
- `npm run typecheck -- --pretty false` — passed.
- `npm run audit:phase9-p9-46-tool-descriptor-prompt-fragment-and-manifest-compatibility -- --strict` — all P9-46 invariants passed.
- `git diff --check` — passed before commit.

Status: `proven` for descriptor/manifest requirements at unit and strict static-audit
tiers; facade runtime and terminal-controller work remain open.
