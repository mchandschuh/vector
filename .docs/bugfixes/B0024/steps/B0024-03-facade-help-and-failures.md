# B0024-03 — Add facade help and descriptive expected failures

## Objective

Expose bounded manifest-scoped `help()` and `help(command)` operations and provide
descriptive, schema-valid feedback for expected facade failures.

## Required work

- Add a generic facade formatter/operation surface rather than SDLC-specific branches.
- Include parameter descriptions, usages, selection guidance, result meaning, and
  related-operation hints.
- Include the relevant documentation snapshot in expected failure responses, including
  non-parameter failures.
- Route only expected classified failures as non-throwing model results.
- Preserve exception behavior for unexpected programming, infrastructure, lease, and
  authority failures where the existing fail-closed contract requires it.

## Acceptance criteria

- `help()` lists only selected operations.
- `help(command)` returns detailed documentation for one selected operation.
- Unknown/unselected commands produce safe guidance without disclosure.
- Parameter, authorization, availability, stale-context, and terminal failures contain
  bounded descriptive recovery information.
- Sensitive values and authority-bearing internals never appear in help or feedback.

## Planned commit

`B0024-C3 — Add manifest-scoped facade help and failure guidance`

## Implementation evidence

- Added `src/core/agentTools/AgentToolFacade.ts` as a transport-neutral selected-manifest
  facade formatter with versioned help and expected-failure contracts.
- Added synthetic Cline `help()` and `help(command)` access. Help is heartbeat/session
  bound, does not invoke the host, and lists only the pinned manifest tools.
- Input-size/schema failures, unavailable operations, and host-classified
  `AgentFacadeExpectedError` failures return schema-validated bounded diagnostics with
  recovery guidance and selected command documentation where disclosure is permitted.
- Lease expiry, session identity failure, heartbeat failure, unexpected host faults,
  output-schema failure, and cleanup behavior remain fail-closed exceptions.
- Added executable `x-negativeExamples` coverage for all three facade schemas.

## Validation

- `npm test -- --run tests/unit/core/agentTools/AgentToolFacade.test.ts tests/unit/runner/ClineAdapter.facade.test.ts tests/unit/runner/ClineAdapter.test.ts tests/unit/runner/ClineAdapter.host-context.test.ts --reporter=dot` — 19 tests passed.
- `npm run typecheck -- --pretty false` — passed.
- `node --check scripts/test/phase8_cline_adapter_test.js` — passed.
- `npm run audit:phase8-cline-adapter -- --strict` — `RESTRICTED_SESSION`,
  `HEARTBEAT_CONTAINMENT`, and `CLEANUP_FIXTURES` proven.
- `git diff --check` — passed before commit.

Status: `proven` for selected help, expected-failure documentation, schema validation,
and fail-closed adapter behavior at unit and strict fake-adapter audit tiers.
