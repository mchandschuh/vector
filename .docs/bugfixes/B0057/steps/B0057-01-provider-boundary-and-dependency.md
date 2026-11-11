---
status: implemented-unproven
---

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

### Status

Implementation completed for the selected provider boundary; live provider execution and
AgentWork lifecycle/materialization remain later-step scope.

### Blocker

The first Act attempt incorrectly treated the unrelated public npm package `llm@1.0.7` as the
only portable candidate. The intended product is the public Git repository
`github.com/mchandschuh/llm`, whose `origin/master` package is version `0.1.0` and exports the
required `ILlmProvider` API. Vector now uses an exact Git commit dependency so the worker image
can resolve it through `npm ci` without a host checkout mount.

### Evidence

- `npm view llm@1.0.7 ...` and tarball inspection identified a different product published by
  `snwfdhmp`, with legacy `lib.js`/CLI contents and no required `ILlmProvider` API.
- `github.com/mchandschuh/llm` is public; its exact `origin/master` package is version `0.1.0`,
  exports `./dist/index.js`, and declares `prepare: npm run build`.
- A disposable npm project installed
  `git+https://github.com/mchandschuh/llm.git#15f0aad68a138c135fada108a3455694181917f` with
  lifecycle scripts enabled; `node` imported the package and reported `complete` as a function.
- Vector's package/lockfile now resolve that exact Git commit, and `node_modules/llm/dist/index.js`
  is present with the public `ILlmProvider` declaration.
- `docker/vector/Dockerfile` runs `npm ci` from Vector's manifest/lockfile and never copies or
  mounts `/home/michael/src/github/llm/`.
- Git status, staged/unstaged diff checks, `git diff --check`, and tracked conflict-marker
  inspection passed before this record was updated.

### Owner and next action

- **Owner:** B0057-01 implementation.
- **Next action:** Complete the adapter tests/build/image checks, then record the scoped commit.

### Implementation

- Added `src/runner/AgentLlmProviderAdapter.ts`, which accepts injected `ILlmProvider`, binds
  requests to exact attempt/target/provenance identity, and maps public success/failure responses
  into the existing `AgentSessionRawCompletion` envelope.
- Added `tests/unit/runner/AgentLlmProviderAdapter.test.ts` covering structured success, text
  success, provider/non-success failure, credential non-persistence, and invalid identity.
- Added the exact public Git dependency
  `git+https://github.com/mchandschuh/llm.git#15f0aad68a138c135fada108a3455694181917f0`.
- Existing Cline/tool execution remains unchanged as the compatibility path.

### Validation

- Disposable exact Git dependency probe: lifecycle build ran; package import succeeded.
- `npm ci --no-audit --no-fund`: passed.
- Focused runner suite: 3 files, 17 tests passed.
- `npm run typecheck`: passed.
- `npm run build`: passed.
- `docker build -f docker/vector/Dockerfile -t vector-runtime:b0057-c02 .`: passed;
  image manifest `sha256:c0f3d51751b1c35bbf963e29f396c404701456cb89011ac9bbce1871b6915252`.

### Limitations and non-claims

The adapter is a standalone provider boundary in this step. B0057-02 will compose AgentWork
prompts, schemas, and trusted files; B0057-03 will connect normalized results to the lease and
materialization lifecycle. No live provider call, AgentWork materialization, lease recovery, or
provider-backed operational evidence is claimed here. The B0056 dossier remains separate and
blocked.
