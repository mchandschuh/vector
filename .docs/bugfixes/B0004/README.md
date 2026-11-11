# B0004 — Isolate the P8-18 profile-driven Cline failure

## STATUS: IMPLEMENTATION_COMPLETED

**No further work is planned for this bugfix.**

## Objective

Determine why the durable P8-18 clarification-author path reaches the B0003
`beforeModel` trace but returns `finishReason=error` without an error payload, while the
interactive Hello World path succeeds with the same installed SDK and provider family.
Produce the smallest safe correction or a precise external/provider blocker.

## Observed contrast

- **Interactive path:** `openrouter` / `openai/gpt-5.6-luna`, `enableTools: true`, broad
  SDK tool set, bounded Hello World prompt; real run completed and host-observed exact
  `Hello World` passed.
- **P8-18 corrected C3 path:** persisted clarification profile selects `openrouter` /
  `openai/gpt-5.6-luna`, `enableTools: false`, and one admitted `extraTools` entry. The
  final fresh run received OpenRouter HTTP 200, made one real Cline tool call, persisted
  the bounded question/wait, and emitted `cline_sdk_response: "Clarification proposed."`.

This contrast is evidence, not a root-cause claim. The next work must isolate model/provider
selection, restricted-tool/session configuration, and SDK error-event reporting without
promoting a diagnostic result to workflow success.

## Boundaries

- Preserve profile/tool authority semantics; the C3 clarification profile now requires only
  a non-authoritative confirmation after its one successful host tool call.
- Do not use the interactive prototype as P8 evidence; it remains a separate smoke path.
- Do not log API keys, raw transcripts, unbounded prompts, tool secrets, or raw provider
  responses.
- Preserve P8-18 durable PostgreSQL/Git isolation and teardown requirements.

## Planned steps

1. [Build a safe configuration matrix reproducer](steps/B0004-01-configuration-matrix.md)
2. [Capture bounded SDK error events](steps/B0004-02-sdk-error-event-receipt.md)
3. [Rerun P8-18 and classify the next blocker](steps/B0004-03-p818-classification.md)

## Required B0004 behavior

- Emit the bounded Cline response text, capped at 250 characters.
- Emit bounded tool-call invocation metadata/input and tool-result/output, each capped at
  250 characters.
- Improve `finishReason=error` diagnostics with safe description, error class, error name,
  recoverability, and returned SDK message when available; never emit secrets, raw prompts,
  transcripts, or unbounded provider responses.
- Preserve B0003 startup configuration traces, caller subscriptions, workflow behavior, and
  cleanup semantics.

## Status

**C3 is proven; P8-18 is still partial.** B0004 established the concrete original cause:
OpenAI-compatible provider routing rejects literal Vector operation IDs containing `.`/`@`.
The adapter now presents a deterministic provider-safe alias while retaining the original pinned
operation ID for host authorization. The final fresh audit also proves Cline-managed HTTP transport
receipts, a real tool call, bounded response receipt, and durable C3 clarification/inbox/wait state.
C4/C5 remain unproven: the next durable blocker is
`SDLC_CLARIFICATION_QUESTION_NOT_OPEN` during human-answer/successor processing.