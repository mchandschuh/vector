# B0001-06 — Wire compiled context into the P8-18 live path

## Objective

Resolve the exact SDLC profile and compiled Workflow context before P8-18 invokes Cline,
then pass the full profile-owned agent settings and transient task context through the
adapter.

## Dependencies

- `/home/michael/src/personal/vector/.docs/bugfixes/B0001/steps/B0001-03-update-sdlc-agent-profiles.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0001/steps/B0001-04-runtime-agent-settings-resolution.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0001/steps/B0001-05-cline-agent-session-configuration.md`

## Finding being corrected

P8-18 currently compiles or has access to workflow context but ignores the compiled
prompt and passes a hardcoded prompt to `ClineAdapter`. The stable profile system prompt
and transient role/task context must have one explicit composition path.

## Scope

Inspect and update only the P8-18 durable live composition and its focused tests:

- `/home/michael/src/personal/vector/scripts/test/phase8_real_agent_javascript_test.js`
- `/home/michael/src/personal/vector/scripts/test/phase8_real_agent_javascript_fixture.mjs`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowContextService.ts`
- `/home/michael/src/personal/vector/modules/sdlc/src/ClarificationWorkflowContextProvider.mjs`
- related manifest/attempt composition tests

Do not modify:

- `/home/michael/src/personal/vector/automation/interactive_hello_world.js`
- unrelated P8-18 workflow behavior;
- the generic queue/reconciliation authority boundary.

## Required execution order

Before invoking Cline:

1. Pull/validate the exact claimed attempt and lease capability.
2. Resolve the exact enabled profile and declaration version required by the target.
3. Compile context through `WorkflowContextService` and retain the bounded bundle/digest
   evidence already defined by that service.
4. Fail closed on blocked, stale, unresolvable, over-budget, redacted-required, or
   lease-invalid context.
5. Compose the literal profile `systemPrompt` with the compiled transient context in a
   deterministic documented order.
6. Select only `agentSettings.modelChain[0]`.
7. Inject the application-owned API key in memory.
8. Pass the complete runtime `agentSettings` object and the composed prompt to
   `ClineAdapter`.
9. Invoke only after the attempt-bound manifest and role tool admission have been
   validated.

The stored profile prompt must not contain task variables. Context compilation is the
only source of transient task-specific role instructions. Do not duplicate the existing
hardcoded role prompt in another profile or fixture field.

## Provider-free behavior

Default, report, preflight, negative, and configuration-validation paths must not import
or invoke a live Cline provider. Live provider use remains explicit opt-in only. Missing
credentials, unavailable models, provider errors, timeouts, refusals, or nondeterministic
agent output are failed/blocked evidence, never reasons to simulate the result.

## Security and evidence

Preserve the existing boundaries:

- the compiled prompt is transient by default;
- only the rendered-prompt digest and safe bundle metadata are durable;
- prompts, credentials, transcripts, and raw sensitive context are excluded from traces,
  output, and failure receipts;
- Cline is an execution engine, not the evidence authority;
- host observations and Workflow/SDLC persistence remain authoritative.

## Tests

Add focused coverage proving:

- the exact profile is resolved before Cline startup;
- context compilation is required and its digest is retained;
- the composed prompt reaches the adapter/SDK;
- the hardcoded prompt is no longer used;
- provider-free modes do not create a Cline session;
- stale/blocked context fails before provider invocation;
- the clarification tool can be reached after SDK startup;
- the existing manifest/lease/tool restrictions remain enforced.

## Validation

```bash
npm test -- tests/unit/runner tests/unit/workflow modules/sdlc/tests/unit
npm run audit:phase8-cline-adapter -- --strict
npm run typecheck
npm run lint
git diff --check
```

The full live audit is reserved for B0001-07 after all preceding changes are complete.

## Completion evidence

Focused tests prove composition and fail-closed behavior. They do not prove PostgreSQL
durability or real provider execution; keep those criteria unproven until the fresh
process audit passes.

## Non-goals

- No autonomous decomposition.
- No same-session transcript continuation.
- No queue insertion changes.
- No broad Cline tools, MCP, network, or shell authority.
- No model-chain escalation.

## Intended commit

`B0001: Wire profile context into P8-18 agents`
