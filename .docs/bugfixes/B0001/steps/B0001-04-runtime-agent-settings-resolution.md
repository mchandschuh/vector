# B0001-04 — Transport the complete runtime agent settings

## Objective

Create the runtime boundary that resolves an exact profile and carries the complete
`agentSettings` object into an agent session without decomposing it into a second profile
configuration model.

## Dependencies

- `/home/michael/src/personal/vector/.docs/bugfixes/B0001/steps/B0001-01-profile-agent-settings-contract.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0001/steps/B0001-02-profile-agent-settings-persistence.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0001/steps/B0001-03-update-sdlc-agent-profiles.md`

## Scope

Inspect and update the runtime composition around:

- `/home/michael/src/personal/vector/src/core/workflow/WorkflowAttemptManifestService.ts`
- `/home/michael/src/personal/vector/src/core/workflow/contracts.ts`
- `/home/michael/src/personal/vector/src/runner/ClineAdapter.ts`
- the P8-18 fixture and any existing runner composition seam

Define a typed runtime configuration that includes the exact profile identity and the
full object:

```ts
interface WorkflowAgentRuntimeConfiguration {
  readonly profileId: string;
  readonly declarationVersion: number;
  readonly roleId: string;
  readonly agentSettings: WorkflowProfileAgentSettings;
  readonly apiKey?: string;
}
```

The full `agentSettings` object must cross the domain/runtime boundary intact. The
presence of this object does not violate the module boundary: generic Workflow owns the
shape and identity mechanics; SDLC owns the role-specific values.

## Required resolution behavior

1. Resolve the exact profile selected by the target's execution requirement.
2. Verify the profile is enabled and its declaration/version identity matches the
   attempt/manifest.
3. Carry `profileId`, declaration version, role ID, and the complete `agentSettings`.
4. Select only `agentSettings.modelChain[0]` for the current runtime.
5. Do not rotate, retry, escalate, or silently choose a later entry.
6. Treat the selected provider/model as role-owned profile data.
7. Obtain an API key through an explicit application-owned secret-injection seam only.
8. Never read provider/model selection from `~/.cline`, global Cline state, or an
   environment variable in the durable P8-18 profile path.
9. Fail closed when profile settings are missing, malformed, disabled, stale, or
   inconsistent with the manifest.

The legacy helper at
`/home/michael/src/personal/vector/automation/lib/model_chain.js` is prior art only.
Do not integrate its escalation behavior in B0001.

## Security and serialization

The API key may exist only in the in-memory runtime object passed to the SDK. It must not
be included in profile declarations, descriptor digests, manifests, durable workflow
records, traces, errors, or audit output. Safe summaries may report presence only.

The profile prompt and model settings must not be copied into unrelated durable records
beyond the exact profile declaration and approved digest/provenance references.

## Tests

Prove with focused unit tests that:

- the runtime retains the same full `agentSettings` object shape;
- the first model-chain entry is selected deterministically;
- a second entry is not selected automatically;
- no environment/global Cline setting overrides provider/model data;
- missing credentials fail at the explicit injection boundary without leaking values;
- profile/version mismatches fail closed;
- serialization and safe summaries exclude the API key and prompt contents where
  required.

## Validation

```bash
npm test -- tests/unit/workflow tests/unit/runner
npm run typecheck
npm run lint
git diff --check
```

## Completion evidence

Record unit evidence for selection and secret boundaries separately from the later live
SDK evidence. Passing these tests does not prove provider execution or durable P8-18
completion.

## Non-goals

- No fallback/escalation implementation.
- No token-limit or profile-level logging implementation.
- No credential storage.
- No changes to the direct interactive prototype.

## Intended commit

`B0001: Add profile-owned agent runtime settings`
