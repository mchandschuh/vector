# B0023-02 — Implement bounded session policy and safe diagnostic handoff

## Objective

Repair the P9-76 live session boundary using a generic, injected, validated policy seam
and safe diagnostic handoff while preserving all existing fail-closed authority and
cleanup behavior.

## Design

- Keep `ClineAdapter` responsible for session execution, tool authorization, heartbeat,
  timeout enforcement, and cleanup.
- Introduce a small validated session-execution policy abstraction for bounded timeout
  and diagnostic metadata. The generic adapter must not know P9-76 semantics.
- Inject time/timer/policy/diagnostic dependencies for deterministic tests.
- Let the P9-76 owner explicitly select a bounded policy appropriate to its complete
  proposal interaction. The policy must have a hard maximum and cannot outlive manifest
  or lease expiry.
- Expose a safe failure summary containing phase, session ID, counters, error code/class,
  elapsed/budget metadata, and cleanup state. Keep raw conversation diagnostics private.
- If a current-run blocked receipt is added, it must remain structurally incapable of
  satisfying a passed live-owner requirement.

## Required work

1. Add or amend the smallest generic policy/diagnostic types and validators.
2. Preserve the existing `ClineSdkSession` and fake-session substitution contract.
3. Add timeout, cleanup, redaction, policy-bound, SDK-error, and no-passed-receipt tests.
4. Wire the P9-76 owner through the generic seam, not a direct provider shortcut.
5. Ensure successful receipt creation remains after proposal validation and verified
   teardown only.

## Non-goals

- No unbounded timeout.
- No automatic retry.
- No authority expansion.
- No receipt-schema weakening.
- No P9-80 gate changes.

## Acceptance criteria

- A valid policy is required and an invalid/unbounded policy fails before provider use.
- Timeout cleanup remains idempotent and verified.
- Existing timeout and SDK failure tests remain passing.
- Diagnostics contain no credentials, prompts, raw transcripts, or unrestricted tool data.
- P9-76 can use the policy explicitly while generic runner behavior remains reusable.

## Planned commit

`B0023-02` — Add bounded session policy and safe live-timeout diagnostics.

## Implementation evidence

- `TestCaseProposalContract` now returns bounded `status: rejected` feedback for expected
  model-correctable validation errors, including stable reason/error codes, retryability,
  and field-specific correction guidance.
- The admitted proposal result schema accepts only the existing non-authoritative valid
  result or the bounded rejection envelope; execution, finalization, and persistence
  authority remain absent.
- The P9-76 owner caps proposal correction attempts at three and returns terminal
  non-retryable feedback rather than throwing expected validation failures through the
  Cline SDK bridge.
- `BoundedClineSessionBudgetPolicy` is injected into `ClineAdapter`, rejects invalid or
  over-limit budgets before SDK creation, clamps heartbeat/session timeout to the
  remaining manifest lifetime, and remains independently testable.
- Focused module/adapter checks pass: 4 files, 22 tests; syntax, manifest, matrix, and
  module-catalog checks pass.
- Fresh explicit-live reruns reached the provider, completed bounded tool calls, and
  verified teardown. They did not produce a valid proposal: one run ended in the bounded
  correction path and another ended with SDK `aborted`; neither emitted a passed receipt.

Status: `implemented-unproven` — provider/model completion remains blocked; the repair
does not substitute a fake receipt or weaken the live gate.

## Validation

```bash
npm test -- --run \
  tests/unit/runner/ClineAdapter.test.ts \
  tests/unit/runner/ClineAdapter.timeout.test.ts \
  tests/unit/runner/ClineAdapter.host-context.test.ts
npm run typecheck -- --pretty false
node --check scripts/test/phase9_test_planner_live_test.js
git diff --check
```