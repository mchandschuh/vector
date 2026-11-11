# B0058-03 — Load closed AgentWork policy from trusted YAML

## Objective

Define and implement a trusted YAML sidecar format for selecting bounded AgentWork policy
parameters while keeping executable behavior in verified module code.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/steps/B0058-01-trigger-matching-and-source-selection.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/steps/B0058-02-structural-readiness-gates.md`
- `/home/michael/src/personal/vector/src/core/modules/NodeModuleLoader.ts`
- `/home/michael/src/personal/vector/src/core/modules/moduleIdentity.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/AgentWorkDefinitionAdmission.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/contracts.ts`
- `/home/michael/src/personal/vector/src/core/config/configTypes.ts`
- Existing module manifests and profile/AgentWork definitions.

## Design

- Use one explicit trusted module-owned YAML sidecar location and declare it in the verified
  module manifest/source identity.
- Validate a closed versioned schema before admission. Unknown keys, executable values,
  arbitrary paths, credentials, URLs, shell expressions, and unbounded values are rejected.
- YAML may select trigger events/types/predicates, target bounds, structural gates, semantic
  provider identity, freshness, scheduling, bootstrap/namespace scope, profile identity,
  schema artifacts, and reviewed file artifacts.
- YAML may reference only stable component IDs and verified artifacts. It cannot define or
  override executable target/readiness/context/prompt/materializer functions.
- The normalized YAML plus executable component IDs and module release identity must contribute
  to the descriptor digest and activation compatibility check.

## Implement

- Add the YAML schema and parser dependency through the repository's approved package/build
  boundary.
- Add verified artifact declaration/loading and normalized config admission.
- Preserve backward compatibility for existing JS-only definitions during an explicit migration
  period; reject conflicting YAML/JS values rather than choosing silently.
- Add safe configuration inspection/diagnostics without exposing secrets or prompt content.

## Test

- Valid YAML loads into a stable descriptor.
- Reject unknown keys, invalid enums/events, duplicate arrays, out-of-range bounds, executable
  values, path traversal, unverified artifacts, digest mismatch, and JS/YAML conflicts.
- Prove reload of the same verified release is idempotent and a changed YAML creates a new
  descriptor/activation identity.
- Synthetic module portability test proves YAML selection works without a core module-ID branch.
- Run schema/module/admission tests, typecheck, build, and diff checks.

## Review

- Confirm YAML is configuration, not an alternate trusted-code execution surface.
- Confirm module source integrity covers the sidecar and referenced artifacts.
- Confirm profile/model selection does not accept credentials or provider secrets.
- Confirm namespace/bootstrap fields are exposed for B0059 but not implemented beyond their
  validated descriptor representation here.

## Commit

`B0058-C04: Add trusted YAML AgentWork policy definitions`

## Completion record

Record the final YAML schema/path, package dependency, provenance rules, negative controls,
portability proof, and commit hash. Do not implement all-namespace processing in this step.
