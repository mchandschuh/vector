# B0003-01 — Add the shared Cline SDK call wrapper and safe trace

## Contract

- Add one reusable wrapper for SDK core creation/session access and configuration
  application.
- Invoke the trace immediately before every model request through `beforeModel`.
- Include provider/model, credential presence, first-250-character system/prompt previews,
  exact source lengths, sanitized tool configurations, and built-in tool count.
- Preserve caller hooks and never emit raw secrets, prompts, transcripts, or context.

## Planned implementation

- Owner: `/home/michael/src/personal/vector/automation/lib/cline_sdk_client.js`.
- Tests: `/home/michael/src/personal/vector/automation/test/cline_sdk_client_test.js`.
- Long-lived owner: B0003 Cline integration diagnostics.

## Evidence gate

- Unit-style Node test with a fake SDK/model hook.
- `git diff --check` and manual security review of the sanitizer.

## Status

Implemented. `/home/michael/src/personal/vector/automation/lib/cline_sdk_client.js`
injects a composable `beforeModel` hook, emits the required bounded event, sanitizes
tool metadata and prompt previews, and never lets diagnostics affect model execution.
`/home/michael/src/personal/vector/automation/test/cline_sdk_client_test.js` proves
multiple calls, hook composition, 250-character bounds, lengths, counts, and leakage
guards.