# Step P8-06 — Add generic durable wait and attempt-condition linkage

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-06`. Workflow mapping: §§35–37, 53–55, and 58–59.

Prerequisites: P8-01 through P8-05 are proven. P8-06 consumes capability-aware claims and their
bound profile/grant provenance, but it does not define SDLC question meaning (P8-07/P8-13), answer
coordination (P8-14), reconciliation scheduling (P8-08), or a live worker/session (P8-11/P8-12).

## Required reading

1. [`../todo.md`](../todo.md) P8-06, human-wait/attempt-linkage coverage entries, dependency chain,
   required invariants, and deferrals; [P8-01](./P8-01-decisions-and-closed-terms.md) through
   [P8-05](./P8-05-capability-aware-claim-selection.md) with their actual final contracts.
2. [`../../../../workflow/workflow_module_detailed_design.md`](../../../../workflow/workflow_module_detailed_design.md)
   §§20–24, 35–37, 51–55, and 58–59.
3. [`../../06/data-flows.md`](../../06/data-flows.md), [`../../06/contracts.md`](../../06/contracts.md),
   [P6-06](../../06/steps/P6-06-attempts-claims-and-leases.md), and
   [P7-07](../../07/steps/P7-07-human-inbox-and-readiness-unblocking.md).
4. `src/core/workflow/contracts.ts`, `WorkflowLeaseService.ts`,
   `PostgresWorkflowAttemptRepository.ts`, `PostgresWorkflowProjectionRepository.ts`, related
   errors, `src/core/storage/postgres/sql/039_workflow_attempt_leases.sql`, and P8-03–P8-05 migrations.
5. `modules/sdlc/src/{ClarificationCommands,HumanInboxProvider,ClarificationGateCommands}.mjs` only
   to understand the later domain boundary; do not change them except fixtures/tests needed to prove
   generic integration boundaries.
6. Existing workflow lease/projection tests, `scripts/test/phase6_workflow_lease_test.js`,
   `scripts/test/phase7_inbox_test.js`, audit manifest, and the process skill's PostgreSQL fixture rules.

## Objective

Add generic durable Workflow suspension for a claim that cannot proceed until a domain condition is
satisfied. The first condition category is `waiting-for-human`, but Workflow persists only opaque
exact condition identity/reason/provenance; it does not parse, answer, or create an SDLC clarification.

Entering a wait must retire the active lease before any human wait is exposed, preserve immutable
attempt history, and make a stale worker incapable of further heartbeat/context/candidate/terminal
mutation. A later domain-validated condition-satisfied event may request dirty-target reconciliation;
it cannot directly assert readiness or create an arbitrary queue entry.

## Required lifecycle and persistence contract

Define additive generic DTOs, errors, and durable state for:

- a wait record with stable wait ID, exact target/attempt reference, opaque condition reference,
  reason code, source idempotency key/digest, correlation ID, requested/entered/resolved/cancelled
  timestamps, and resolution disposition;
- an attempt lifecycle that distinguishes `leased`, `waiting-for-human`, `released`, `expired`,
  `completed`, `failed`, and `executed-not-recorded`; do not recast `waiting-for-human` as ordinary
  release or failure;
- a token-fenced `enterWait` operation that requires the active lease capability and validates that
  no candidate/external effect state makes wait unsafe under the P8-01 contract;
- idempotent replay of the same wait request, conflict/non-mutation for different request content,
  and exact wait/attempt correlation read DTOs; and
- a generic `conditionSatisfied` intake seam sufficient for P8-14/P8-08, which validates a known
  wait/condition/target identity and produces a dirty notification request rather than interpreting
  domain payload.

The atomic transition must use the database transaction/locks so either the attempt is in
`waiting-for-human` and its lease is inactive, or neither state changes. No active queue claim,
active lease, or execution-capable token may remain for that attempt. Clarify whether later claim
selection uses a successor target or a reevaluated target; do not retarget an immutable attempt.

## Numbered delivery steps

1. **Design the state machine and recovery table.** Document allowed source/target states, active
   lease effects, duplicate semantics, cancellation/supersession, expiry/reaper interaction, and
   `executed-not-recorded` exclusion. Define exact condition-reference validation and whether one
   attempt permits one current wait; reject an ambiguous multi-wait policy in this slice.
2. **Add generic core persistence.** Add only next numbered core-owned migration(s) and inventory
   entries. Evolve `workflow_attempts` check constraints/operation records additively and add generic
   wait table/indexes/foreign keys as required. Do not alter historical migrations or add `sdlc_*`
   storage. Preserve ability to migrate an existing P6 database and retain old attempt history.
3. **Implement repositories/service.** Keep SQL repositories internal. Add a generic service behind
   a DTO-only façade suitable for later P8-09 runner composition. Atomically validate active token,
   lock attempt/lease/condition identities in deterministic order, persist/replay wait, deactivate
   lease, update attempt state, and reject stale/released/expired/wrong-worker/wrong-condition calls.
4. **Test lifecycle negatives.** Prove successful wait removes active lease; stale token heartbeat,
   context compilation, candidate write, complete/fail/release, and second worker claim are rejected
   afterward; duplicate exact wait is idempotent; changed idempotency input conflicts; invalid/missing
   condition and wrong attempt leave no durable state; cancellation/supersession/expiry retain history;
   restart/reaper behavior remains recoverable. Each rejected mutation has named read-after-rejection
   state/lease/wait assertions.
5. **Add strict PostgreSQL audit.** Register a dedicated Phase 08 wait audit with generated namespace,
   profiles/workers/targets/attempts. Prove token-fenced lease-to-wait atomicity, no worker allocation
   while waiting, durable attempt-condition linkage, duplicate/restart/reclaim behavior, and no direct
   queue readiness/SDLC answer side effect. Tear down all wait/attempt/lease/projection fixtures and
   prove absence.
6. **Validate and commit.** Run focused core/integration tests, migration replay/compatibility,
   typecheck/lint, audit manifest/matrix checks, strict audit, and `git diff --check`; record exact
   evidence in the dossier and commit only P8-06 changes. **Proposed commit message:**
   `P8-06: Add durable workflow wait state`

## Implementation notes

- Existing `workflow_attempts.state` is constrained to `leased`, `completed`, `failed`, `released`,
  `expired`, and `executed-not-recorded`; existing operation rows also omit wait. Add state/operation
  handling deliberately in the next migration, repository row mapping, and error tests.
- Existing `release` is not a human wait: it lacks condition/correlation provenance and may make work
  reclaimable under a different policy. Never emulate wait by silently releasing a lease.
- Existing `WorkflowContextService.compile()` rechecks active lease before/after rendering. Preserve
  this fence so a wait transition invalidates in-flight compilation safely.
- P8-08 owns periodic/on-condition reconciliation. This row may return a generic dirty-notification
  request but must not run the reconciler or enqueue work.

## Explicit non-goals

Do not create/persist an SDLC clarification, expose a human inbox, answer a condition, create a
successor, run background reconciliation, add notifications/webhooks, launch a worker/Cline session,
or make `waiting-for-human` a generic approval/acceptance state.

## Definition of done

`P8-06` is `proven` only when strict PostgreSQL evidence proves an active token-fenced attempt can
atomically enter a durable condition-linked wait with no surviving worker allocation, while stale,
duplicate, expired, cancelled, or malformed transitions retain safe recoverable history and cannot
mutate readiness or domain semantics.
