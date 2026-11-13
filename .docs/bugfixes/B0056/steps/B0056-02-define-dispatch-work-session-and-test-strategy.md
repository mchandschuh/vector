---
schema: vector-bugfix-step/v1
status: planned
bugfixId: B0056
stepUid: B0056-02
orderKey: "02000000"
hierarchyDepth: 1
mode: atomic
scopeState: pending
decompositionState: not-applicable
---

# B0056-02 — Define dispatch, work-session, and test strategy

## Status

`planned`

## Objective

Define deterministic evidence for the B0056 generic work-queue dispatch and lease-associated work-session protocol.

## Dependencies

- `/home/michael/src/personal/vector/.docs/bugfixes/B0056/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0056/steps/B0056-01.md` (retained blocked baseline prerequisite)
- `/home/michael/src/personal/vector/.docs/work-queues/work-queue-dispatch-refactor.md`

## Inputs

| ID | Kind | Reference | Purpose |
| --- | --- | --- | --- |
| INPUT-REQUIREMENTS | requirement | #requirement/B-0056_REQ_001 | Approved dispatch, session, transport, disposition, and migration requirements. |
| INPUT-DESIGN | design | #artifact/work-queue-dispatch-refactor | Existing dispatch and queue boundary document updated by the final protocol requirements. |
| INPUT-BASELINE | artifact | #artifact/B0056-01-baseline | Retained historical unit/audit baseline and evidence limits. |

## Requirements

| ID | Requirement |
| --- | --- |
| REQ-CONTEXT | VECTOR_WORK_SESSION_ID, VECTOR_WORK_SESSION_TOKEN, VECTOR_WORK_ATTEMPT_ID, VECTOR_WORK_LEASE_ID, and VECTOR_WORK_SESSION_ENDPOINT are absent or complete; partial context fails before any request and the token is never exposed. |
| REQ-ROUTING | Complete context routes CLI and command-file HTTP requests to VECTOR_WORK_SESSION_ENDPOINT with x-vector-work-session-id, x-vector-work-attempt-id, x-vector-work-lease-id, and Authorization: Bearer headers. |
| REQ-TRANSACTION | Claim, session, process, mutation, commit/rollback, fencing, uncertainty, and disposition are ordered and observable without external-side-effect rollback claims. |
| REQ-QUEUE | Closed dispatch/profile validation, exact target identity, freshness, readiness, deduplication, lease, heartbeat, expiry, and recovery are covered. |

## Invariants and test ownership

Every invariant has an explicit test-case owner. Implementing tasks must add assertions to the named test boundaries before claiming the invariant proven.

| Invariant | Fail-closed rule | Test cases |
| --- | --- | --- |
| INV-NO-FALLBACK | A complete work context never silently falls back to the public/control endpoint. | TC-CONTEXT, TC-TRANSPORT |
| INV-NO-TOKEN-LEAK | The session token is absent from arguments, logs, stdout/stderr, JSON bodies, audit output, and structured errors. | TC-CONTEXT, TC-TRANSPORT |
| INV-IDS-NO-AUTH | Session, attempt, or lease IDs without a valid matching token and active fencing state cannot authorize mutation. | TC-CONTEXT, TC-LIFECYCLE |
| INV-LOCAL-FAIL | vector --local fails closed whenever any work-session context variable is present. | TC-CONTEXT, TC-TRANSPORT |
| INV-UNCERTAINTY | Timeout, lease loss, commit uncertainty, or rollback uncertainty is recorded as executed-not-recorded. | TC-LIFECYCLE, TC-WORKFLOW |
| INV-EXACT-TARGET | A queued item retains its expanded dispatch identity and exact record version and does not silently retarget. | TC-DISPATCH, TC-LEASE, TC-WORKFLOW |

### Invariant test map

- `INV-NO-FALLBACK` is tested by `TC-CONTEXT, TC-TRANSPORT`.
- `INV-NO-TOKEN-LEAK` is tested by `TC-CONTEXT, TC-TRANSPORT`.
- `INV-IDS-NO-AUTH` is tested by `TC-CONTEXT, TC-LIFECYCLE`.
- `INV-LOCAL-FAIL` is tested by `TC-CONTEXT, TC-TRANSPORT`.
- `INV-UNCERTAINTY` is tested by `TC-LIFECYCLE, TC-WORKFLOW`.
- `INV-EXACT-TARGET` is tested by `TC-DISPATCH, TC-LEASE, TC-WORKFLOW`.

## Test cases

### TC-DISPATCH — Validate closed dispatch and immutable queued identity

- **Type:** `unit`
- **Requirement level:** `required`
- **Purpose:** Verify unknown fields, profile expansion, provider parameters, descriptor digest, exact targets, freshness, and deduplication.
- **Expected outcome:** Dispatch validation rejects unknown/invalid definitions and queued identity remains stable.
- **Pass criteria:** All schema/provider/normalization assertions pass and duplicate/stale targets are rejected or coalesced.
- **Evidence tier:** `unit`
- **Fixtures:** FIX-UNIT-BOUNDARY
- **Procedure:**
- **Mode:** `executable`
- **Target:** work-queue implementation and schema fixtures
- **Steps:**
  1. Prepare bounded fixtures and the declared authority boundary.
  2. Execute the scenario and capture only bounded evidence.
  3. Assert the expected protocol behavior and cleanup.
- **Command:** `npm test -- --runInBand`
- **Limitations:** Does not prove production external side effects are rollbackable.

### TC-LEASE — Exercise lease heartbeat expiry and fencing

- **Type:** `integration`
- **Requirement level:** `required`
- **Purpose:** Prove claim ownership and stale-worker rejection across heartbeat, expiry, recovery, and fencing.
- **Expected outcome:** Only the active lease/fencing holder can continue or finalize work.
- **Pass criteria:** Fresh database tests pass with stale attempts rejected.
- **Evidence tier:** `integration`
- **Fixtures:** FIX-MANAGED-BOUNDARY
- **Procedure:**
- **Mode:** `executable`
- **Target:** managed PostgreSQL workflow fixtures
- **Steps:**
  1. Prepare bounded fixtures and the declared authority boundary.
  2. Execute the scenario and capture only bounded evidence.
  3. Assert the expected protocol behavior and cleanup.
- **Command:** `npm test -- --runInBand`
- **Limitations:** Does not prove production external side effects are rollbackable.

### TC-CONTEXT — Validate complete and partial work-session context

- **Type:** `unit`
- **Requirement level:** `required`
- **Purpose:** Test absent context compatibility, all partial combinations, complete context, malformed values, and reserved-variable override rejection.
- **Expected outcome:** Absent context preserves normal endpoint behavior; any partial context and local mode fail closed.
- **Pass criteria:** Every partial combination fails before request send and reserved values cannot be overridden.
- **Evidence tier:** `unit`
- **Fixtures:** FIX-UNIT-BOUNDARY
- **Procedure:**
- **Mode:** `executable`
- **Target:** CLI environment and config fixtures
- **Steps:**
  1. Prepare bounded fixtures and the declared authority boundary.
  2. Execute the scenario and capture only bounded evidence.
  3. Assert the expected protocol behavior and cleanup.
- **Command:** `npm test -- --runInBand`
- **Limitations:** Does not prove production external side effects are rollbackable.

### TC-TRANSPORT — Verify session endpoint headers and redaction

- **Type:** `integration`
- **Requirement level:** `required`
- **Purpose:** Send CLI, command-file, nested, and HTTP requests through a managed server and inspect bounded evidence.
- **Expected outcome:** Requests use the session endpoint and required headers without exposing the token.
- **Pass criteria:** Headers and route are exact; token is absent from all captured output/body/error forms.
- **Evidence tier:** `integration`
- **Fixtures:** FIX-MANAGED-BOUNDARY
- **Procedure:**
- **Mode:** `executable`
- **Target:** managed HTTP server and redaction capture
- **Steps:**
  1. Prepare bounded fixtures and the declared authority boundary.
  2. Execute the scenario and capture only bounded evidence.
  3. Assert the expected protocol behavior and cleanup.
- **Command:** `npm test -- --runInBand`
- **Limitations:** Does not prove production external side effects are rollbackable.

### TC-LIFECYCLE — Verify commit rollback and uncertainty disposition

- **Type:** `integration`
- **Requirement level:** `required`
- **Purpose:** Run successful, non-zero, timeout, lease-loss, commit-uncertain, and rollback-uncertain process cases.
- **Expected outcome:** Success commits; safe failure rolls back; uncertainty is executed-not-recorded.
- **Pass criteria:** Database state and disposition match the policy table; external effects are explicitly not claimed rollbackable.
- **Evidence tier:** `operational`
- **Fixtures:** FIX-MANAGED-BOUNDARY
- **Procedure:**
- **Mode:** `executable`
- **Target:** managed PostgreSQL transaction/session fixtures
- **Steps:**
  1. Prepare bounded fixtures and the declared authority boundary.
  2. Execute the scenario and capture only bounded evidence.
  3. Assert the expected protocol behavior and cleanup.
- **Command:** `npm test -- --runInBand`
- **Limitations:** Does not prove production external side effects are rollbackable.

### TC-WORKFLOW — Verify habits representative workflow

- **Type:** `integration`
- **Requirement level:** `required`
- **Purpose:** Resolve exact habit versions, apply readiness, invoke trusted workflow, and exercise Vector mutations through CLI/HTTP.
- **Expected outcome:** Successful score commits and failed score rolls back without generic domain materializer code.
- **Pass criteria:** Representative path passes success/failure and recovery assertions.
- **Evidence tier:** `integration`
- **Fixtures:** FIX-MANAGED-BOUNDARY
- **Procedure:**
- **Mode:** `executable`
- **Target:** habits records, graph/script, work-session server
- **Steps:**
  1. Prepare bounded fixtures and the declared authority boundary.
  2. Execute the scenario and capture only bounded evidence.
  3. Assert the expected protocol behavior and cleanup.
- **Command:** `npm test -- --runInBand`
- **Limitations:** Does not prove production external side effects are rollbackable.

### TC-REMOVAL — Verify AgentWork deletion boundary

- **Type:** `inspection`
- **Requirement level:** `required`
- **Purpose:** Search generic queue code and contracts for obsolete AgentWork output/materialization branches after migration.
- **Expected outcome:** Obsolete AgentWork-specific queue processing is absent while generic infrastructure remains.
- **Pass criteria:** Static inventory has no forbidden paths/branches and retained generic tests pass.
- **Evidence tier:** `inspection`
- **Fixtures:** FIX-UNIT-BOUNDARY
- **Procedure:**
- **Mode:** `inspection`
- **Target:** repository source and fixture tree
- **Steps:**
  1. Prepare bounded fixtures and the declared authority boundary.
  2. Execute the scenario and capture only bounded evidence.
  3. Assert the expected protocol behavior and cleanup.
- **Command:** `grep -RIn AgentWork src tests`
- **Limitations:** Does not prove production external side effects are rollbackable.

## Fixtures

| ID | Name | Purpose | Setup | Teardown |
| --- | --- | --- | --- | --- |
| FIX-UNIT-BOUNDARY | cli-and-transport-unit-boundary | Exercise environment/config parsing, redaction, and routing without live credentials. | Use isolated process environment and fake transport/server spies. | Clear all VECTOR_WORK_* values and remove bounded captures. |
| FIX-MANAGED-BOUNDARY | managed-postgres-http-work-session | Exercise durable queue/session/transaction behavior against disposable PostgreSQL and managed HTTP. | Prepare a fresh database and managed public/control/session HTTP boundary with teardown hooks. | Rollback/close connections, stop HTTP server, and remove temporary evidence. |

## Coverage

| Coverage | Requirements | Invariants | Tests | Rationale |
| --- | --- | --- | --- | --- |
| COV-QUEUE | REQ-QUEUE | INV-EXACT-TARGET | TC-DISPATCH, TC-LEASE | Schema, provider, queue, and lease cases cover admission and authoritative target ownership. |
| COV-CONTEXT | REQ-CONTEXT, REQ-ROUTING | INV-NO-FALLBACK, INV-NO-TOKEN-LEAK, INV-IDS-NO-AUTH, INV-LOCAL-FAIL | TC-CONTEXT, TC-TRANSPORT | Unit and managed HTTP cases cover fail-closed completeness, routing, headers, and secrecy. |
| COV-LIFECYCLE | REQ-TRANSACTION | INV-UNCERTAINTY, INV-IDS-NO-AUTH | TC-LIFECYCLE, TC-WORKFLOW, TC-REMOVAL | Lifecycle, representative workflow, and deletion-boundary cases cover transaction authority and limits. |

## Explicit non-goals

- Do not claim green aggregate evidence before execution.
- Do not claim rollback of external side effects.

## Commit

`B0056-C04: Define dispatch, work-session, and test strategy`

## Completion record

Record the final test-case matrix, invariant-to-test mapping, exact commands, evidence tier, blockers, and commit hash before this step is marked complete.
