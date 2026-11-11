# B0001 — Profile-driven autonomous-agent runtime configuration

## STATUS: IMPLEMENTATION_COMPLETED

**No further work is planned for this bugfix.**

## Overview

B0001 corrects the configuration boundary between versioned Workflow/SDLC agent
profiles, compiled Workflow context, application-owned provider credentials, and the
Cline runtime.

The existing profiles already describe autonomous roles through capabilities, admitted
tool operations, authority restrictions, runner constraints, filesystem/network posture,
and output contracts. However, they do not yet provide the explicit runtime settings
needed to start a Cline session deterministically. The current P8-18 path also ignores
compiled role/task context and starts Cline without required provider, model, and system
prompt fields.

This is a breaking profile-contract change. Existing profile declarations, fixtures,
seeds, and durable configuration must be updated to the new schema; the old
`modelConstraints` shape is not translated or defaulted.

## Observed issue

The fresh P8-18 live audit reaches the Cline SDK session-start boundary and fails before
any tool invocation:

```text
Cannot read properties of undefined (reading 'trim')
toolCalls=0
toolCallAttempts=0
```

The installed `@cline/core` `CoreSessionConfig` declares `providerId`, `modelId`, and
`systemPrompt` as required. The current `ClineAdapter` omits those fields and the live
path currently resolves provider/model settings through environment or global Cline
configuration rather than from the exact role profile and application runtime
configuration.

The exact minified SDK `.trim()` call has not been independently isolated. Therefore the
remediation supplies and tests all required SDK string fields rather than relying on a
single-field diagnosis.

## Approved remediation

### Profile-owned `agentSettings`

Every autonomous Workflow profile will define a required, extensible object:

```json
{
  "agentSettings": {
    "systemPrompt": "Literal stable role instructions.",
    "modelChain": [
      {
        "provider": "openrouter",
        "model": "vendor/model-name"
      }
    ]
  }
}
```

The initial contract is intentionally small:

- `systemPrompt` is literal, bounded, immutable profile data;
- variable/template syntax is not supported;
- `modelChain` contains ordered `{ provider, model }` entries;
- the first entry is selected deterministically for now;
- model escalation, fallback, and retry selection are deferred;
- OpenRouter-style provider/model naming is the initial convention;
- core does not hardcode a vendor/model catalog.

The object is deliberately extensible so later profile-owned settings such as token
limits, debug logging, retry policy, or other runtime controls can be added without
creating a second configuration boundary. Each future field must still receive explicit
validation, descriptor-digest coverage, persistence handling, and tests.

### Runtime transport

The runtime carries the complete `agentSettings` object with exact profile identity:

```ts
{
  profileId,
  declarationVersion,
  roleId,
  agentSettings,
  apiKey
}
```

The API key is application-owned and injected in memory only. At the Cline boundary,
the adapter derives the SDK fields from the complete runtime configuration:

```text
agentSettings.modelChain[0].provider  -> providerId
agentSettings.modelChain[0].model     -> modelId
agentSettings.systemPrompt           -> systemPrompt
application secret injection         -> apiKey
```

Provider/model selection must not silently come from `~/.cline`, global Cline state, or
environment variables in the durable P8-18 role path.

### Context composition

The stable profile `systemPrompt` and transient task-specific Workflow context have
different ownership:

- the profile owns stable role behavior and restrictions;
- `WorkflowContextService` owns bounded, deterministic, task-specific context;
- the runtime composes them in a documented deterministic order before Cline starts;
- the stored system prompt never contains task variables;
- rendered context remains transient by default, with approved digest/provenance metadata
  retained for reproducibility.

P8-18 must stop passing a duplicated hardcoded prompt and instead resolve the exact
profile, compile the leased target context, and pass the resulting runtime configuration
to `ClineAdapter`.

## Security and authority boundaries

B0001 preserves the existing Workflow/SDLC control-plane boundaries:

- profile descriptors contain policy, not credentials;
- API keys are never stored in profiles, manifests, digests, durable context bundles,
  traces, failure receipts, or audit output;
- prompts, transcripts, and sensitive context are not emitted in diagnostics;
- Cline remains an execution engine, not the evidence authority;
- host observations and durable Workflow/SDLC records remain authoritative;
- manifest-selected tools, lease checks, heartbeats, schema validation, cleanup, and
  restricted Cline session flags remain enforced;
- default, report, preflight, and negative paths remain provider-free;
- live provider execution remains explicit opt-in.

The generic core must remain domain-neutral. SDLC supplies role vocabulary and concrete
profile values; core supplies generic contract validation, persistence, digesting, and
runtime mechanics. No SDLC role-ID branch belongs in `src/core/`.

## Breaking migration policy

Backward compatibility is intentionally out of scope for this bugfix. The implementation
must:

1. replace the active `modelConstraints` profile contract;
2. add durable persistence for `agentSettings` through a numbered core migration;
3. update all existing SDLC profile definitions;
4. update profile fixtures, audit fixtures, declaration requests, and durable seed/config
   code;
5. explicitly redeclare or supersede old immutable declarations;
6. fail closed rather than fabricate prompts or models for legacy rows.

No module-owned SQL or DDL is permitted. Any required schema change belongs under
`src/core/storage/postgres/sql/` and the append-only migration inventory.

## Implementation steps

Each step is intended to be independently reviewable, testable, and committed after its
own evidence boundary:

1. [Define the agent-settings profile contract](steps/B0001-01-profile-agent-settings-contract.md)
2. [Persist agent settings in Workflow profiles](steps/B0001-02-profile-agent-settings-persistence.md)
3. [Update SDLC autonomous-agent profiles](steps/B0001-03-update-sdlc-agent-profiles.md)
4. [Transport the complete runtime agent settings](steps/B0001-04-runtime-agent-settings-resolution.md)
5. [Pass explicit profile settings to Cline](steps/B0001-05-cline-agent-session-configuration.md)
6. [Wire compiled context into the P8-18 live path](steps/B0001-06-p818-context-and-live-path-wiring.md)
7. [Validate the profile-to-Cline correction](steps/B0001-07-focused-validation-and-live-audit.md)
8. [Document and close the profile-driven runtime change](steps/B0001-08-documentation-and-final-review.md)

## Validation expectations

The steps require progressively stronger evidence:

- focused unit tests for contract normalization, digesting, secret rejection, runtime
  selection, and adapter forwarding;
- repository/migration integration tests for durable profile round-tripping and fail-closed
  legacy behavior;
- module tests and SDLC strict audits for migrated profile declarations;
- fake-SDK adapter audit for required startup fields and restricted tool behavior;
- static gates including typecheck, lint, audit-manifest coverage, module catalog/core
  extract checks, and `git diff --check`;
- a fresh disposable PostgreSQL/Git/container P8-18 live audit proving SDK startup,
  tool invocation, clarification persistence, and unchanged downstream authority
  boundaries.

Unit or fake-SDK success does not prove real provider execution, durable persistence,
or end-to-end P8-18 completion. A provider outage, refusal, timeout, missing credential,
model unavailability, SDK startup failure, or teardown failure remains blocked/failed
evidence rather than an opportunity to simulate success.

## Explicitly deferred

B0001 does not implement:

- model-chain escalation, fallback, or retry selection;
- token limits;
- per-profile logging or debug controls;
- autonomous decomposition;
- transcript continuation or persistence;
- broad Cline tools, MCP, network, shell, or remote transport authority;
- changes to the direct `automation/interactive_hello_world.js` prototype;
- provider credential storage;
- promotion of model output or `finishReason` as evidence.

## Current status

The B0001 contract, migration, SDLC profile updates, runtime settings boundary, explicit
Cline adapter configuration, and P8-18 composition are implemented through the numbered
commits below. Focused unit, persistence integration, module, and fake-SDK evidence passed
at their required tiers. The final fresh disposable P8-18 audit proved the durable C2 graph
and C3-B1 manifest, then reached SDK session start and returned `finishReason=error` before
any tool call; clarification persistence/wait and downstream C4/C5 remain unproven. B0001
therefore records the live criterion as blocked/implemented-unproven rather than claiming
real-provider or end-to-end P8-18 completion.

Commit sequence: `72ff304` (contract), `897b177` (persistence), `e723e3f` (SDLC profiles),
`308921c` (runtime settings), `dba7e74` (Cline boundary), `8d54905` (P8-18 composition),
and `4def36a` (validation evidence/dossier). The existing typecheck runner-session export
errors and SDLC command-registry collision remain separately owned blockers.

Related current-task evidence and limitations are recorded in:

- [`/home/michael/src/personal/vector/.docs/current-task/todo.md`](../../current-task/todo.md)
- [`/home/michael/src/personal/vector/.docs/current-task/notes.md`](../../current-task/notes.md)
- [`/home/michael/src/personal/vector/.docs/current-task/review.md`](../../current-task/review.md)
