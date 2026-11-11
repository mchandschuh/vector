# B0004-02 — Capture bounded SDK error events

## Contract

Extend the shared Cline access seam, or add a separate diagnostic adapter, to capture
bounded SDK/runtime `agent_error`/model-finish classifications around each matrix case.
Preserve the B0003 trace and never allow diagnostics to alter workflow behavior.

Record only safe error class/code/message metadata, finish reason, provider/model, case
ID, and lifecycle correlation. Redact prompts, credentials, transcripts, tool values, and
raw provider responses.

The same shared receipt must also emit bounded assistant response text and tool-call
invocation/result previews, capped at 250 characters each.

## Evidence

- Unit test for event normalization/redaction/caps.
- Live or fake-runtime evidence showing whether the SDK emits an underlying error event.

## Status

Proven. The focused wrapper/adapter tests establish bounded normalization and redaction, and two
fresh live P8-18 runs emitted the underlying empty SDK error followed by `finishReason=error`.
No response or tool-call event was emitted. The safe adapter failure receipt contained
`WORKFLOW_CLINE_SDK_ERROR`, `errorClass=unknown`, and `finishReason=error`; raw provider details
remain unavailable.