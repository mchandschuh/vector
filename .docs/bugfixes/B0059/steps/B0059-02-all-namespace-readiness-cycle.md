# B0059-02 — Process AgentWork readiness across configured or all namespaces

## Objective

Make the server-owned AgentWork readiness cycle enumerate and process either one configured
namespace or all current namespaces with independent activation/cursor state.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/steps/B0059-01-namespace-scope-and-bootstrap-contract.md`
- `/home/michael/src/personal/vector/src/server/agentWorkReadinessCycle.ts`
- `/home/michael/src/personal/vector/src/server/agentWorkReadinessSupervisor.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/activation.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/batchCoordinator.ts`
- `/home/michael/src/personal/vector/src/core/namespaces/NamespaceService.ts`
- `/home/michael/src/personal/vector/src/core/journal/GraphChangeJournal.ts`

## Design

- Enumerate namespaces deterministically for all mode.
- For each namespace, activate the exact definition/module release and process its own cursor
  and contiguous journal interval.
- Isolate one namespace/definition failure so other namespaces continue, while returning
  bounded aggregate status and preserving the failed scope for retry.
- Use explicit bootstrap mode per namespace; never use an unaligned scan-current shortcut.
- Keep the supervisor lifecycle single-cycle for cursor safety, while allowing multiple queue
  targets produced across namespaces.
- Include namespace results in health/status without exposing prompts or secrets.

## Implement

- Add namespace enumeration dependency/injection and cycle scope selection.
- Refactor activation/cursor loop to process configured/all scope.
- Add bootstrap/backfill policy handling, new-namespace inclusion, deterministic ordering,
  per-scope failure reporting, and stop/pause semantics.
- Preserve existing transaction/receipt/CAS behavior.

## Test

- Configured mode processes only N and never reads/activates M.
- All mode processes N and M with independent cursors/receipts.
- Existing records are included under explicit from-sequence bootstrap.
- A failure in one namespace does not advance or corrupt another namespace's cursor.
- Restart resumes each namespace independently without duplicate queue admission.
- Newly created namespace joins the next all-scope cycle under the declared bootstrap policy.
- Empty namespace, disabled definition, unavailable release, and namespace deletion behavior.
- Run fresh PostgreSQL integration tests, focused unit tests, typecheck, build, and diff checks.

## Review

- Confirm activation/cursor keys include namespace and exact definition generation.
- Confirm no namespace gets another namespace's records or cursor.
- Confirm all mode does not serialize agent execution; it only scopes readiness discovery.
- Confirm no habits/module-ID branch is added.

## Commit

`B0059-C03: Process AgentWork readiness across namespace scopes`

## Completion record

Record multi-namespace database identifiers, results, failure isolation, restart evidence,
and commit hash.
