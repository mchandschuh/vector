# B0003 — Trace every Cline SDK model call safely

## STATUS: IMPLEMENTATION_COMPLETED

**No further work is planned for this bugfix.**

## Objective

Standardize Cline SDK initialization and session access through a Vector-owned wrapper,
then emit a bounded `cline_sdk_start_config` trace immediately before every model call.
This is per-LLM-call observability; it is not a session-start or startup-failure task.

## Required trace

Each model request must emit an event with this shape (values are bounded/sanitized):

```json
{
  "event": "cline_sdk_start_config",
  "providerId": "openrouter",
  "modelId": "vendor/model",
  "apiKeyConfigured": true,
  "systemPrompt": "{first 250 characters}",
  "systemPromptLength": 1234,
  "prompt": "{first 250 characters}",
  "promptLength": 456,
  "tools": [{ "name": "tool-name", "description": "...", "inputSchema": {} }],
  "builtInToolCount": 0
}
```

The first 250 characters of both the effective system prompt and effective model-call
prompt are mandatory. Raw API keys, full prompts, transcripts, context, or secrets must
never appear in the trace. Tool metadata is sanitized before emission.

## Scope and boundaries

- Use the installed SDK's supported `beforeModel` hook so the event is emitted once for
  each actual model request, including subsequent tool-loop turns.
- Preserve caller-provided hooks and SDK configuration; the wrapper adds diagnostics but
  does not change authority, tool, lease, cleanup, or workflow-result behavior.
- Route direct Vector-owned JavaScript SDK construction through the wrapper. The
  TypeScript `ClineAdapter` remains the workflow authority boundary and continues to
  receive an injected session/factory in tests.
- Do not claim provider authentication, model availability, tool execution, persistence,
  or P8-18 completion from this diagnostic event.

## Steps

1. [Add the shared Cline SDK call wrapper and safe trace](steps/B0003-01-shared-cline-call-wrapper.md)
2. [Route SDK callers and validate per-call coverage](steps/B0003-02-route-callers-and-validate.md)

## Current status

B0003-01 and B0003-02 are implemented. The shared wrapper uses the installed
`config.hooks.beforeModel` pre-model-call interception point, preserves caller hooks, and
routes the P8-18 JavaScript fixture, P8-19 Python fixture, automation roles, and Hello
World path through one SDK access seam. Focused wrapper tests, syntax checks, the strict
P8 fake-SDK audit, automation suite, lint, and diff checks pass. Repository typecheck
retains unrelated pre-existing missing workflow-runner exports.

**Interactive Hello World reassessment:** `npm run test:interactive-hello-world` passed,
and the explicit live JavaScript run completed with `finishReason=completed`, created
`index.js`, independently ran `node index.js` with exact `Hello World` output, and removed
the temporary repository. B0003 is implementation-complete and successful on this
interactive path. The separate P8-18 profile-driven failure remains tracked for B0004.

**Fresh P8-18 reassessment:** the disposable PostgreSQL/Git live rerun reached the
clarification-author model request and emitted `cline_sdk_start_config` with the effective
profile-owned `openrouter` / `openai/gpt-4o-mini` configuration, bounded prompt previews,
one admitted tool, and `builtInToolCount: 0`. The SDK still returned `finishReason=error`
without an error payload after the trace; C3–C5 remain unproven. The disposable database,
repository, and container were removed and verified absent.