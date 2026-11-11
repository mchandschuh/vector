# B0023-01 — Reproduce and classify the P9-76 live timeout

## Objective

Reproduce the P9-76 provider-backed test-planner timeout and identify the failure
boundary without guessing that provider latency is the root cause.

## Owned defect

`WORKFLOW_CLINE_SESSION_TIMEOUT` occurs after the live owner reaches the provider but
before it produces a valid proposal and current-run passed receipt. The current owner
does not expose enough safe structured information to distinguish provider transport,
SDK non-settlement, model/tool interaction, host validation, runner budget, and owner
harness behavior.

## Required work

1. Run the focused live owner and the canonical explicit-live aggregate under fresh
   disposable PostgreSQL fixtures using the existing allowlisted provider configuration.
2. Capture only bounded/redacted lifecycle data: phase, elapsed budget, session ID,
   provider/model identity, tool-call attempts/completions, SDK diagnostic class, timeout
   code, cleanup outcome, run ID, and teardown/absence.
3. Inspect the private completed-conversation diagnostic artifact when available, without
   copying prompts, credentials, raw responses, or unrestricted tool content into durable
   promotion evidence.
4. Classify the failure as provider, SDK/transport, runner policy, owner harness, or
   mixed. Record uncertainty explicitly when the run cannot distinguish causes.
5. Add only focused regression/diagnostic tests required to reproduce the classification;
   do not modify P9-80.

## Acceptance criteria

- The exact failure phase and timeout budget are observable without secrets.
- Cleanup and fixture absence are proven on success, failure, and timeout paths.
- The result distinguishes confirmed facts from hypotheses.
- No live passed receipt is emitted for an incomplete proposal or missing teardown.
- A diagnostic-only or blocked outcome is not claimed as P9-76 promotion evidence.

## Completion evidence

Focused ClineAdapter regressions passed before the repair. A fresh task-owned live
fixture reached the provider and recorded bounded private diagnostics showing:

- successful SDK transport response;
- successful `sdlc.test-planner.read-bounded-context@1` call;
- two `sdlc.test-planner.propose@1` attempts;
- host rejection `SDLC_TEST_CASE_PROPOSAL_SHAPE_INVALID` after the model used
  `kind: "test-case"` instead of the owner-required `kind: "security"`;
- no valid proposal/current-run receipt before the session budget was exhausted;
- task-owned container/process cleanup and no remaining fixture container.

The evidence supports a correction-loop/feedback-contract classification. It does not
prove provider transport failure or justify an unbounded timeout.

## Planned commit

`B0023-01` — Record P9-76 timeout classification and focused diagnostic regression evidence.

Status: proven in `B0023-C1`.

## Validation

```bash
npm run audit:phase9-p9-76-test-planner-live -- --allow-live-agents --strict
npm run audit:log-all --allow-live-agents --strict
npm test -- --run tests/unit/runner/ClineAdapter.test.ts tests/unit/runner/ClineAdapter.timeout.test.ts
git diff --check
```

Provider configuration or session behavior may block live reproduction. If so, record
the exact command/result and retain the status as `blocked` or `implemented-unproven`.