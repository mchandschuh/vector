---
schema: vector-bugfix-step/v1
status: planned
bugfixId: B0056
stepUid: B0056-10
orderKey: "10000000"
hierarchyDepth: 1
mode: atomic
scopeState: pending
decompositionState: not-applicable
---

# B0056-10 — Validate and close the refactor

## Status

`planned`

## Objective

Validate the complete B0056 dispatch, queue, lease, work-session, transport, process, workflow, removal, and recovery refactor.

## Dependencies

- B0056-02 through B0056-09 must be implemented and individually committed.
- `/home/michael/src/personal/vector/.docs/bugfixes/B0056/steps/B0056-01.md` remains a historical blocked baseline and is not reclassified here.

## Validation targets

| ID | Kind | Reference | Purpose |
| --- | --- | --- | --- |
| TARGET-REFACTOR | task | #task/B-0056 | The complete B0056 implementation boundary. |
| TARGET-MANAGED | artifact | #artifact/managed-vector-server | Managed PostgreSQL and HTTP evidence boundary. |

## Procedures

### VAL-SCHEMA — validate-task-and-dispatch-contracts

- **Description:** Validate task envelopes, dispatch/profile schemas, normalization, provider parameters, and immutable identity.
- **Reason:** Closed versioned configuration and queued identity are prerequisites for runtime evidence.
- **Objectives:** #objective/OBJ-QUEUE
- **Test cases:** #test-case/TC-DISPATCH
- **Evidence tier:** `unit`
- **Mode:** `executable`
- **Target:** Repository schemas and dispatch fixtures
- **Steps:**
  1. Run the local task/schema validator.
  2. Run focused dispatch/profile normalization tests.
  3. Inspect descriptor digest and persisted expanded definition assertions.
- **Command:** `npm test -- --runInBand`
- **Expected:** `passed` (exit 0)
- **Assertions:** Unknown fields/providers/parameters are rejected.; Queued identity remains immutable.

### VAL-ADMISSION — validate-target-readiness-and-leases

- **Description:** Validate exact target/readiness admission, deduplication, freshness, lease heartbeat expiry, recovery, and fencing against managed PostgreSQL.
- **Reason:** Queue authority and stale-target rejection must be proven with durable state.
- **Objectives:** #objective/OBJ-QUEUE
- **Test cases:** #test-case/TC-DISPATCH, #test-case/TC-LEASE
- **Evidence tier:** `integration`
- **Mode:** `executable`
- **Target:** Managed PostgreSQL queue and lease boundary
- **Steps:**
  1. Prepare a fresh disposable database.
  2. Run focused queue/lease integration tests.
  3. Verify teardown and report bounded evidence.
- **Command:** `npm test -- --runInBand`
- **Expected:** `passed` (exit 0)
- **Assertions:** Exact record versions are retained.; Expired/stale/fenced attempts cannot finalize.

### VAL-CONTEXT — validate-work-session-transport

- **Description:** Validate absent/complete/partial work-session context, endpoint routing, headers, token secrecy, command-file/nested propagation, and local-mode rejection.
- **Reason:** Transport is the authorization boundary for process-owned mutations.
- **Objectives:** #objective/OBJ-CONTEXT
- **Test cases:** #test-case/TC-CONTEXT, #test-case/TC-TRANSPORT
- **Evidence tier:** `integration`
- **Mode:** `executable`
- **Target:** CLI, command-file, HTTP client, and managed HTTP server
- **Steps:**
  1. Run all partial-context cases and assert no request is sent.
  2. Run complete-context requests and inspect route/headers.
  3. Scan bounded logs, errors, bodies, and arguments for the token.
  4. Run --local with active context and assert stable rejection.
- **Command:** `npm test -- --runInBand`
- **Expected:** `passed` (exit 0)
- **Assertions:** No fallback occurs.; Required headers are exact.; The token is absent from all output forms.; Local mode fails closed.

### VAL-LIFECYCLE — validate-transaction-dispositions

- **Description:** Validate process invocation, commit/rollback ordering, non-zero behavior, timeout, lease loss, and uncertain finalization mapping.
- **Reason:** Disposition must reflect what the server knows, not assumptions about child-process or external effects.
- **Objectives:** #objective/OBJ-LIFECYCLE
- **Test cases:** #test-case/TC-LIFECYCLE, #test-case/TC-WORKFLOW
- **Evidence tier:** `operational`
- **Mode:** `operational`
- **Target:** Managed work-session transaction and trusted process boundary
- **Steps:**
  1. Run successful process and verify commit/complete.
  2. Run retryable/non-zero process and verify rollback/release or fail.
  3. Run timeout/lease-loss/commit-uncertain/rollback-uncertain cases.
  4. Verify external side effects are recorded only as non-claims.
- **Command:** `npm test -- --runInBand`
- **Expected:** `passed` (exit 0)
- **Assertions:** Success commits.; Safe failure rolls back.; Uncertainty maps to executed-not-recorded.

### VAL-REMOVAL — validate-representative-workflow-and-removal

- **Description:** Validate habits.score representative dispatch and confirm obsolete AgentWork queue/materialization processing is deleted while generic infrastructure remains.
- **Reason:** The migration boundary must be complete before closure.
- **Objectives:** #objective/OBJ-WORKFLOW, #objective/OBJ-REMOVAL
- **Test cases:** #test-case/TC-WORKFLOW, #test-case/TC-REMOVAL
- **Evidence tier:** `inspection`
- **Mode:** `inspection`
- **Target:** Habits workflow and repository source tree
- **Steps:**
  1. Run representative success/failure workflow tests.
  2. Search for forbidden AgentWork queue/output/materialization references.
  3. Run retained generic queue/session/transaction tests.
- **Command:** `git grep -n AgentWork -- src modules tests scripts`
- **Expected:** `passed` (exit 0)
- **Assertions:** Habits success commits and failure rolls back.; Obsolete AgentWork-specific queue processing is absent.

## Invariant validation matrix

| Invariant | Required test cases |
| --- | --- |
| INV-NO-FALLBACK | TC-CONTEXT, TC-TRANSPORT |
| INV-NO-TOKEN-LEAK | TC-CONTEXT, TC-TRANSPORT |
| INV-IDS-NO-AUTH | TC-CONTEXT, TC-LIFECYCLE |
| INV-LOCAL-FAIL | TC-CONTEXT, TC-TRANSPORT |
| INV-UNCERTAINTY | TC-LIFECYCLE, TC-WORKFLOW |
| INV-EXACT-TARGET | TC-DISPATCH, TC-LEASE, TC-WORKFLOW |

The final validation must show where each invariant was tested and attach bounded evidence to the relevant procedure. A passing schema check alone is insufficient.

## Explicit non-goals

- Do not claim production readiness from static or local validation alone.
- Do not claim external side effects are rollbackable.

## Completion record

- Planned result state: `implemented-unproven`.
- Record every procedure execution, finding, evidence tier, limitation, non-claim, and final commit hash.

## Commit

`B0056-C12: Validate and close the B0056 dispatch and work-session refactor`
