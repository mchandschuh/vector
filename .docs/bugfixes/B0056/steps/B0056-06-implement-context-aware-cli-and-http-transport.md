---
schema: vector-bugfix-step/v1
status: planned
bugfixId: B0056
stepUid: B0056-06
orderKey: "06000000"
hierarchyDepth: 1
mode: atomic
scopeState: pending
decompositionState: not-applicable
---

# B0056-06 — Implement context-aware CLI and HTTP transport

## Status

`planned`

## Objective

Read and validate all five work-session variables, route active requests to the session endpoint, propagate headers, reject local mode, and preserve nested command-file behavior.

## Dependencies

- `/home/michael/src/personal/vector/.docs/bugfixes/B0056/steps/B0056-05-*.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0056/steps/B0056-02-define-dispatch-work-session-and-test-strategy.md`
- `/home/michael/src/personal/vector/.docs/work-queues/work-queue-dispatch-refactor.md`

## Change intent

- **Change intent:** `refactor`
- **Change types:** `production-code`, `test-code`

## Inputs

| ID | Kind | Reference | Purpose |
| --- | --- | --- | --- |
| INPUT-STRATEGY | testStrategy | #result/B-0056-10000000 | Required invariant and test coverage strategy. |
| INPUT-DESIGN | design | #artifact/work-queue-dispatch-refactor | Approved dispatch and queue boundary. |
| INPUT-PREVIOUS | implementation | #result/B-0056-40000000 | Previous task output and dependency boundary. |

## Owned paths

- `src/cli/`
- `src/server/clientTransport.ts`
- `src/server/httpServer.ts`
- `src/commands/`

## Implementation requirements

- Read all five reserved environment values.
- Fail closed on partial/malformed context before sending a request.
- Route active CLI and command-file requests to VECTOR_WORK_SESSION_ENDPOINT without fallback.
- Propagate required headers and bearer token while redacting it from output.
- Reject --local whenever work context is present and preserve nested propagation.

## Planned changes

| Change | Type | Summary | Paths |
| --- | --- | --- | --- |
| CHANGE-CLI-TRANSPORT | production-code | Add context-aware endpoint routing, headers, local rejection, and command-file propagation. | src/cli/, src/server/ |
| CHANGE-TRANSPORT-TESTS | test-code | Add routing, header, redaction, and failure-case tests. | tests/ |

## Tests and invariant coverage

The implementation must add or update tests before claiming the step complete. Test-case references below are the required evidence boundary.

| Test case | Implementation path |
| --- | --- |
| #test-case/TC-CONTEXT | src/cli/ |
| #test-case/TC-TRANSPORT | tests/ |

Relevant invariant ownership:

| Invariant | Tests owned by this step |
| --- | --- |
| INV-NO-FALLBACK | TC-CONTEXT, TC-TRANSPORT |
| INV-NO-TOKEN-LEAK | TC-CONTEXT, TC-TRANSPORT |
| INV-IDS-NO-AUTH | TC-CONTEXT |
| INV-LOCAL-FAIL | TC-CONTEXT, TC-TRANSPORT |

## Verification boundary

- Planned result state: `blocked`.
- Verification state: `not-run`.
- No implementation or runtime evidence is claimed by this preparation record.

## Explicit non-goals

- Do not broaden the task into a generic domain materializer.
- Do not expose VECTOR_WORK_SESSION_TOKEN in any output or persisted artifact.

## Commit

`B0056-C08: Implement context-aware CLI and HTTP transport`

## Completion record

Record changed paths, test commands, invariant assertions, evidence tier, limitations, and commit hash before marking this step complete.
