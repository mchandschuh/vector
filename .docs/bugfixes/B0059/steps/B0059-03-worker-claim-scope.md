# B0059-03 — Fence worker pulls to configured or all namespaces

## Objective

Expose namespace scope in worker registration/claim and enforce it in durable queue selection
so a configured worker cannot broaden itself to all namespaces.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/steps/B0059-01-namespace-scope-and-bootstrap-contract.md`
- `/home/michael/src/personal/vector/src/core/workflow/contracts.ts`
- `/home/michael/src/personal/vector/src/core/workflow/PostgresWorkflowAttemptRepository.ts`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowRunnerControlService.ts`
- `/home/michael/src/personal/vector/src/server/workerControlProtocol.ts`
- `/home/michael/src/personal/vector/src/runner/PullWorker.ts`
- `/home/michael/src/personal/vector/src/runner/WorkerControlClient.ts`
- Existing workflow worker registration migrations/tests.

## Design

- Normalize worker scope at registration and bind it to registration generation/digest.
- Configured scope adds an exact `target_namespace` queue predicate.
- All scope intentionally omits that predicate but remains limited by active worker profile,
  capabilities, leases, and exact target revalidation.
- Claim requests cannot widen a configured registration or select a namespace outside its
  registered scope.
- Keep multiple workers and multiple namespaces concurrently claimable; existing target/lease
  uniqueness and `FOR UPDATE SKIP LOCKED` remain the duplicate authority.

## Implement

- Extend generic worker registration/claim DTOs, persistence, manifests, and HTTP protocol with
  namespace scope and scope digest.
- Add migration/index/query changes required for claim filtering and registration provenance.
- Update `PullWorker` and worker runtime configuration to select configured/all explicitly.
- Keep scope policy generic and do not add domain module branches.

## Test

- Configured worker claims only its namespace.
- Attempted scope widening is rejected.
- All worker claims across namespaces remain possible.
- Two workers claim different exact targets concurrently.
- Same target duplicate claim remains rejected/idempotent.
- Registration replacement/stale generation/lease expiry preserves scope fencing.
- Run fresh PostgreSQL workflow lease/worker integration tests, protocol tests, typecheck,
  build, and diff checks.

## Review

- Confirm claim filtering is durable SQL authority, not process-local filtering.
- Confirm scope digest does not contain credentials or prompts.
- Confirm an all-scope worker is an explicit operator choice and not a fallback.
- Confirm this step does not impose one-at-a-time AgentWork execution.

## Commit

`B0059-C04: Fence worker claims to namespace scope`

## Completion record

Record migration, SQL claim tests, protocol evidence, concurrency/recovery results, and commit
hash.
