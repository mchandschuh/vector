# Step P6-06 — Durable attempts, claims, and leases

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P6-06`. Workflow mapping: W4.
Prerequisite: `P6-05` proven.

## Required reading

1. `../data-flows.md` and `role-runners-cli.md`
2. `../../../../workflow/workflow_module_detailed_design.md` §§20–24, 37, 51–53
3. `.docs/long-term-planning/phase4_iterate_supervised_run_2026-09-11.md` §§lease gaps

## Objective

Implement generic durable attempts and competing-worker-safe leases before any
unattended runner execution is permitted.

## Numbered delivery steps

1. **Design:** Fix attempt state machine, claim-time revalidation, `worker_instance`,
   `lease_id`, `claim_token`, claimed/heartbeat/expiry timestamps, idempotency,
   cancellation, expiry/reclaim, and unknown-external-effect recovery semantics.
2. **Implementation:** Add generic core-owned migrations/services/commands for
   claim-next, heartbeat/renew, complete/fail/release, expiry reaping, and recovery.
3. **Tests/audit:** Use real PostgreSQL and competing worker processes to prove one
   winner, stale-token rejection, renewal, crash/expiry reclaim, duplicate result
   idempotency, and no duplicate lease for a repository write scope.
4. **Commit:** Commit attempt/lease storage, protocol, and concurrency evidence together.

## Explicit non-goals

Do not invoke a model or tool; no status file substitutes for a durable lease.

## Definition of done

`P6-06` is `proven` with crash-safe, competing-worker-safe durable claim/lease behavior.