# B0059-01 — Define namespace scope and bootstrap contracts

## Objective

Define validated generic DTOs for configured/all namespace scope and explicit activation
bootstrap without changing domain semantics or silently scanning current state.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/.docs/current-task/todo.md`
- `/home/michael/src/personal/vector/.docs/current-task/notes.md`
- `/home/michael/src/personal/vector/.docs/current-task/review.md`
- `/home/michael/src/personal/vector/src/core/agentWork/activation.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/contracts.ts`
- `/home/michael/src/personal/vector/src/server/agentWorkReadinessCycle.ts`
- `/home/michael/src/personal/vector/src/core/namespaces/NamespaceService.ts`
- `/home/michael/src/personal/vector/src/core/modules/moduleIdentity.ts`
- B0058's normalized YAML policy contract, when B0058 is proven.

## Design

- Add a domain-neutral scope union: configured exact namespace or all namespaces.
- Require explicit bootstrap mode and validate non-negative bounded sequence values.
- Include normalized scope/bootstrap identity in descriptor/activation compatibility and safe
  diagnostics.
- Preserve existing configured single-namespace behavior as an explicit compatibility mode.
- Reject ambiguous values, configured-without-namespace, all-with-namespace if the format is
  closed to that combination, negative/unsafe sequences, and implicit scan-current.

## Implement

- Add contracts/validation and configuration mapping at the narrowest generic boundaries.
- Define how runtime environment/configuration and trusted YAML precedence is resolved and
  documented. Do not allow an environment value to silently override a persisted trusted
  definition identity.
- Add activation request/bootstrap fields needed by later cycle work without implementing
  enumeration yet.

## Test

- Valid configured/all policies and bootstrap modes.
- Invalid/missing scope and sequence values.
- Stable scope/configuration digests and activation identity changes.
- Backward compatibility for existing explicit namespace callers.
- Typecheck, focused tests, build, and diff checks.

## Review

- Confirm no default namespace fallback masks an explicit all/configured choice.
- Confirm no current-graph scan is introduced without a journal-aligned bootstrap contract.
- Confirm this step does not add habits vocabulary or module-ID branches.

## Commit

`B0059-C02: Define configured and all namespace AgentWork scope`

## Completion record

Record exact DTO/config decisions, tests, compatibility notes, and commit hash.
