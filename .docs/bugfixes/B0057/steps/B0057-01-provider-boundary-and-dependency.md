# B0057-01 — Add the ILlmProvider boundary and portable dependency

## Objective

Create the generic Vector worker adapter boundary over `ILlmProvider` and establish a
portable dependency/build strategy for the LLM package without changing any domain module.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/.docs/current-task/todo.md`
- `/home/michael/src/personal/vector/.docs/current-task/notes.md`
- `/home/michael/src/personal/vector/.docs/current-task/review.md`
- `/home/michael/src/personal/vector/src/runner/AgentWorkerRuntimeFactory.ts`
- `/home/michael/src/personal/vector/src/runner/ClineAdapter.ts`
- `/home/michael/src/personal/vector/src/runner/AgentWorkerProcess.ts`
- `/home/michael/src/personal/vector/src/core/workflow/contracts.ts`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowAgentRuntimeService.ts`
- `/home/michael/src/github/llm/src/types.ts`
- `/home/michael/src/github/llm/src/index.ts`
- `/home/michael/src/github/llm/schemas/request/v1/request.schema.json`
- `/home/michael/src/github/llm/schemas/response/v1/response.schema.json`

## Design

- Add a provider-neutral adapter with an injected `ILlmProvider` seam.
- Define the smallest Vector-owned request DTO needed to bind completion to one exact
  AgentWork attempt without persisting prompt content.
- Select a portable package dependency/build arrangement. A local checkout may be used for
  development, but the lockfile and worker image must resolve the same public package API
  without relying on an undeclared host path at runtime.
- Keep Cline/tool execution available behind an explicit compatibility mode; do not silently
  change tool-role semantics in this step.
- Keep credentials in memory only and ensure provider errors are bounded and sanitized.

## Implement

- Add the provider adapter/factory under `src/runner/` or the narrowest generic runtime
  location established by the existing architecture.
- Add or update TypeScript contracts for injected `ILlmProvider`, normalized request identity,
  and bounded completion result mapping.
- Add the dependency/package-lock/container changes required by the selected portable strategy.
- Do not add AgentWork definition-specific fields, YAML loading, habits code, or materialization
  in this step.

## Test

- Inject a fake `ILlmProvider` and prove the adapter forwards provider/model/system prompt and
  bounded task data without credentials in the request receipt.
- Prove provider errors, malformed response envelopes, and non-success statuses fail closed.
- Prove the compatibility mode remains selectable and does not invoke the new provider path.
- Run the affected unit tests, `npm run typecheck`, `npm run build`, and package/container
  dependency checks applicable to the selected strategy.

## Review

- Confirm Vector imports only the public `ILlmProvider` contract and does not reach into
  private LLM package internals.
- Confirm no provider-specific or domain-specific branch was added to `src/core/`.
- Confirm the worker image does not depend on `/home/michael/src/github/llm/` being mounted.
- Confirm no secret, raw provider response, transcript, or prompt is persisted/logged.
- If the portable dependency cannot be proven, leave the step blocked with the exact build
  and packaging failure rather than selecting an undocumented workaround.

## Commit

`B0057-C02: Add the Vector ILlmProvider execution boundary`

## Completion record

The implementing agent must record the exact files, dependency strategy, tests, build/image
checks, evidence tier, limitations, and commit hash here. Do not claim model execution or
AgentWork materialization from this contract-only step.
