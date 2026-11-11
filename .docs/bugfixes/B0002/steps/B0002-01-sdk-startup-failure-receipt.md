# B0002-01 — Preserve sanitized SDK startup failure details

## Objective

Preserve the installed Cline SDK's bounded startup result details when a non-interactive
session returns an error before any tool call. The adapter must retain phase/session/
attempt metadata, finish reason, typed error class when supplied, bounded sanitized
message, and tool-call counts.

## Scope

- `/home/michael/src/personal/vector/src/runner/ClineAdapter.ts`
- `/home/michael/src/personal/vector/scripts/test/phase8_real_agent_javascript_test.js`
- `/home/michael/src/personal/vector/tests/unit/runner/ClineAdapter.test.ts`
- current-task dossier

## Required behavior

1. Extend the SDK session start result type to accept the installed SDK's optional
   `error`, `errorClass`, and `errorReported` result fields without importing SDK internals.
2. Normalize nested or direct start results into a bounded failure receipt when the
   finish reason is not `completed`.
3. Preserve classifications such as `auth`, `context_window_exceeded`, and `unknown`
   without treating them as successful execution evidence.
4. Sanitize and cap error messages; redact credentials, prompts, context, transcripts,
   and other sensitive values.
5. Emit a safe `cline_session_failed` trace for a returned startup error and preserve
   cleanup behavior.
6. Keep success behavior unchanged and do not add provider invocation or simulation.

## Tests

- successful start has no failure receipt;
- returned auth failure produces a sanitized failure receipt;
- context-window/unknown classifications are preserved;
- nested SDK result payloads are accepted;
- missing error details produce a bounded fallback classification;
- long messages are capped and secret/prompt values are absent;
- existing restricted tools, heartbeat, cleanup, and failure tests remain passing.

## Validation

```bash
npm test -- tests/unit/runner/ClineAdapter.test.ts
npm run audit:phase8-cline-adapter -- --strict
npm run lint
npm run typecheck
git diff --check
```

## Non-goals

- No SDK dependency upgrade or SDK source change.
- No event subscription implementation; that is B0002-02 if required.
- No fresh provider/live audit; that is B0002-03.

## Intended commit

`B0002: Preserve Cline startup failure details`