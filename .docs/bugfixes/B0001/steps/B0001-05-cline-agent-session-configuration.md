# B0001-05 — Pass explicit profile settings to Cline

## Objective

Fix the Cline session-start configuration boundary so every durable autonomous-agent
session receives explicit provider, model, API key, and system-prompt values derived from
the resolved runtime agent settings.

## Dependencies

- `/home/michael/src/personal/vector/.docs/bugfixes/B0001/steps/B0001-04-runtime-agent-settings-resolution.md`

## Finding being corrected

The current live P8-18 run reaches `sdk.session.start` and fails before any tool attempt:

```text
TypeError: Cannot read properties of undefined (reading 'trim')
toolCalls=0
toolCallAttempts=0
```

The current adapter starts the SDK without `providerId`, `modelId`, or `systemPrompt`.
The installed `@cline/core` `CoreSessionConfig` declares those fields as required. The
exact minified SDK `.trim()` call has not been independently isolated, so the correction
must supply and test all required string fields rather than assuming one culprit.

## Scope

Primary files:

- `/home/michael/src/personal/vector/src/runner/ClineAdapter.ts`
- `/home/michael/src/personal/vector/tests/unit/runner/ClineAdapter.test.ts`
- `/home/michael/src/personal/vector/scripts/test/phase8_cline_adapter_test.js`

Update the adapter API so it accepts the typed runtime agent configuration from
B0001-04. Do not make the adapter rediscover provider/model settings.

At the SDK start boundary, derive the SDK fields from the complete runtime object:

```ts
const selected = runtime.agentSettings.modelChain[0];

config: {
  providerId: selected.provider,
  modelId: selected.model,
  apiKey: runtime.apiKey,
  systemPrompt,
  // existing restricted session settings
}
```

`systemPrompt` must be the literal profile prompt composed with the separately compiled
transient context according to the approved runner composition. It must not be treated as
a template or exposed in diagnostics.

## Existing restrictions to preserve

The adapter must continue to:

- disable built-in tools;
- disable spawn-agent behavior;
- disable agent teams;
- disable MCP settings tools;
- expose only manifest-selected callable extra tools;
- enforce manifest expiry and lease heartbeat;
- validate bounded tool input/output schemas;
- redact and cap tool argument previews;
- preserve sanitized failure receipts;
- abort, stop, dispose, and clean up on success/failure;
- avoid treating model output or `finishReason` as workflow evidence.

Do not log or include in failure receipts:

- system prompts;
- compiled context;
- API keys;
- transcripts;
- raw tool-sensitive values.

## Tests

Extend focused adapter tests to assert the exact start config includes:

- `providerId` from the selected profile entry;
- `modelId` from the selected profile entry;
- the injected API key in the SDK call only;
- the expected composed system prompt;
- existing restricted-session flags and callable tools.

Add negative assertions that traces, failure receipts, and safe output do not contain the
prompt or API key. Add a fake-SDK audit assertion that the session passes startup and
reaches the extra-tool execution boundary.

The test factory must be updated to supply complete runtime settings; do not weaken the
adapter contract with optional placeholder values merely to preserve old tests.

## Validation

```bash
npm test -- tests/unit/runner/ClineAdapter.test.ts
npm run audit:phase8-cline-adapter -- --strict
npm run typecheck
npm run lint
git diff --check
```

## Completion evidence

The fake-SDK audit proves adapter startup/configuration and restricted-tool behavior, not
real provider use. Record it as a separate evidence tier from the disposable live audit.

## Non-goals

- No changes to Cline's SDK implementation.
- No global provider/model lookup.
- No model-chain fallback/escalation.
- No transcript persistence.

## Intended commit

`B0001: Configure Cline from agent profile settings`
