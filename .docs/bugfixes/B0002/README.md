# B0002 — Preserve and classify live Cline startup failures

## STATUS: IN_PROGRESS

**No further work is planned for this bugfix.**

## Objective

The B0001 correction supplies explicit profile-owned provider, model, prompt, and
application-owned API-key values to Cline. The next fresh P8-18 run reaches
`sdk.session.start` without reproducing `undefined.trim`, but the SDK returns
`finishReason: "error"` before any tool invocation. The current live wrapper retains
only the finish reason and discards the bounded SDK error/classification payload.

B0002 adds diagnostic preservation so the next live run can distinguish authentication,
model/context, transport, and unknown SDK/provider failures without treating any of them
as workflow success.

## Scope and boundaries

- Preserve only bounded, sanitized startup failure metadata.
- Keep prompts, compiled context, API keys, transcripts, and raw provider responses out
  of traces, receipts, and durable records.
- Preserve the existing Cline/Workflow authority, tool, lease, cleanup, and evidence
  boundaries.
- Do not simulate provider execution or promote `finishReason` to workflow evidence.
- B0002-01 is adapter/result preservation. B0002-02 may add pre-start SDK event capture
  if the preserved result is insufficient. B0002-03 owns the fresh live rerun and
  classification decision.

## Steps

1. [Preserve sanitized SDK startup failure details](steps/B0002-01-sdk-startup-failure-receipt.md)
2. B0002-02 — Capture pre-start SDK error events if result preservation is insufficient.
3. B0002-03 — Rerun the fresh live P8-18 audit and classify the provider/SDK blocker.

## Current status

B0002-01 is implemented and committed as `0108bbc`. Focused adapter tests, the strict
fake-SDK audit, lint, and diff checks pass; repository typecheck retains the pre-existing
runner-session export errors. The fresh B0002-03 live rerun now emits a sanitized startup
failure receipt but still receives no SDK error payload/classification and returns
`finishReason=error` before any tool call. P8-18 remains blocked/unproven. B0002-02 is
the next step: capture pre-start SDK/runtime error events if the installed host exposes
them, without promoting the run or simulating provider behavior.