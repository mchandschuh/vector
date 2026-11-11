---
status: proven
---

# B0057-01 — Add the ILlmProvider boundary and portable dependency

## Objective

Create the generic Vector worker adapter boundary over `ILlmProvider` and establish a
portable dependency/build strategy for the LLM package without changing any domain module.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/src/runner/AgentWorkerRuntimeFactory.ts`
- `/home/michael/src/personal/vector/src/runner/AgentWorkerExecutionMode.ts`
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

- Integrate `AgentWorkerExecutionMode` into `AgentWorkerRuntimeFactory`; the existing Cline path
  must be selected only through explicit `cline-compatibility` mode, while
  `structured-completion` must fail closed until the later request/lifecycle steps provide its
  runtime implementation.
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

`B0057-C02-followup: Integrate worker-factory execution modes`

## Completion record

### Status

The provider boundary, response-envelope hardening, and explicit runtime-factory execution-mode
selection are implemented and freshly validated for this step. `cline-compatibility` constructs
the existing Cline worker path; `structured-completion` fails closed with
`AGENT_WORKER_STRUCTURED_COMPLETION_RUNTIME_UNAVAILABLE` until B0057-02/03 provide that path.
The step is `proven` for its bounded provider/dependency/runtime-factory scope. Live provider
execution and AgentWork lifecycle/materialization remain later-step scope.

### Blocker history

The first Act attempt incorrectly treated the unrelated public npm package `llm@1.0.7` as the
only portable candidate. The intended product is the public Git repository
`github.com/mchandschuh/llm`, whose `origin/master` package is version `0.1.0` and exports the
required `ILlmProvider` API. Vector now uses an exact Git commit dependency so the worker image
can resolve it through `npm ci` without a host checkout mount. This dependency issue is resolved.

### Validation limitation and resolved authority issue

- **Limitation:** The current full `npm test -- --reporter=dot` run exited 1 with 343 passed
  files, 39 failed files, 2 skipped files, 1,671 passed tests, 14 failed tests, and 5 skipped
  tests. The 14 failures are PostgreSQL integration tests reporting
  `SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string`.
- **Evidence classification:** This broad run used ambient database configuration rather than
  the required fresh disposable PostgreSQL process documented in the B0057-02 through B0059
  step testing sections, so it is not valid fresh-database evidence and does not block the
  provider-only unit/build/package gate. B0057-04 owns the later fresh integration/recovery
  gate.
- **Resolved authority:** The original implementation remains in
  `91879c52bc396f83d8ca7553f485036f12e0c5b1`; the scoped hardening is recorded under the
  distinct follow-up subject `B0057-C02-followup: Harden ILlmProvider response validation`.
- **Resolved runtime gap:** `AgentWorkerExecutionMode` is integrated into
  `AgentWorkerRuntimeFactory`; compatibility mode selects the existing Cline worker path and
  structured mode fails closed without silently falling back.
- **Resolved authority issue:** The prior duplicate-subject blocker is resolved by assigning this
  correction the unique subject `B0057-C02-followup: Integrate worker-factory execution modes`.
- **Next action:** Preserve this step's evidence and continue to B0057-02 only after this scoped
  commit is verified. Later steps own structured request composition, lifecycle/materialization,
  and recovery evidence.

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
- Final scoped `git diff --check` and tracked conflict-marker inspection passed for the
  follow-up changes before commit.

### Owner and next action
- **Owner:** B0057-01 implementation operator.
- **Disposition:** The authority and duplicate-subject blockers are resolved; the bounded
  runtime-factory correction is implemented and validated below.
- **Next action:** Continue to B0057-02. Reserve fresh disposable PostgreSQL validation for the
  steps that require persistence/integration evidence.

### Implementation

- Added `src/runner/AgentLlmProviderAdapter.ts`, which accepts injected `ILlmProvider`, binds
  requests to exact attempt/target/provenance identity, and maps public success/failure responses
  into the existing `AgentSessionRawCompletion` envelope.
- Added `tests/unit/runner/AgentLlmProviderAdapter.test.ts` covering structured success, text
  success, provider/non-success failure, credential non-persistence, and invalid identity.
- Added the exact public Git dependency
  `git+https://github.com/mchandschuh/llm.git#15f0aad68a138c135fada108a3455694181917f0`.
- Added `src/runner/AgentWorkerExecutionMode.ts` and focused selector tests defining the
  explicit `cline-compatibility` and `structured-completion` branches.
- Integrated the selector into `AgentWorkerRuntimeFactory`; compatibility mode is the explicit
  default, unknown modes fail closed, and structured completion does not silently fall back to
  Cline before its later request/lifecycle implementation exists.
- Added factory-level regression tests proving the selected creator is the only creator invoked.
- Hardened response-envelope validation so malformed, wrong-schema, and invalid-output provider
  responses fail closed without leaking provider details.
- Existing Cline/tool execution remains unchanged as the compatibility path.

### Validation

- Disposable exact Git dependency probe: lifecycle build ran; package import succeeded.
- `npm ci --no-audit --no-fund`: passed.
- Focused runner suite (`npx vitest run tests/unit/runner/AgentLlmProviderAdapter.test.ts
  tests/unit/runner/AgentWorkerProcess.test.ts tests/unit/runner/ClineAdapter.test.ts
  tests/unit/runner/ClineAdapter.timeout.test.ts tests/unit/runner/ClineAdapter.facade.test.ts
  tests/unit/runner/ClineAdapter.prompt.test.ts tests/unit/runner/ClineAdapter.host-context.test.ts`):
  passed, 7 files and 31 tests after final edits.
- `npm run typecheck`: passed.
- `npm run build -- --pretty false`: passed.
- `npm ls llm --depth=0`: passed with `llm@0.1.0` at the exact Git commit.
- Public package import probe for `complete`, `REQUEST_SCHEMA`, and `RESPONSE_SCHEMA`: passed.
- Exact package/lockfile comparison and no-host-checkout/mount scan: passed.
- `npx vitest run tests/unit modules/habits/tests/unit --exclude "modules/sdlc/**" --reporter=dot`:
  passed 192 files and 923 tests after final edits.
- `npx vitest run tests/unit/runner/AgentWorkerExecutionMode.test.ts --reporter=dot`: passed 2
  tests before the runtime-factory correction; the final focused runner command below passed 13
  tests across 3 files.
- `npm run lint`: passed.
- `docker build -f docker/vector/Dockerfile -t vector-runtime:b0057-c02-review .`: passed;
  the image imported the public `llm` API in a fresh container.
- `npm test -- --reporter=dot`: exited 1 with 343 passed files, 39 failed files, 2 skipped
  files, 1,671 passed tests, 14 failed tests, and 5 skipped tests. All 14 failures were
  PostgreSQL integration tests with the infrastructure error
  `SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string`; no focused B0057
  runner test failed. This run was not fresh-container evidence.
- Final `git diff --check` and tracked conflict-marker inspection: passed.
- Final focused runner suite (`npx vitest run tests/unit/runner/AgentWorkerExecutionMode.test.ts
  tests/unit/runner/AgentLlmProviderAdapter.test.ts tests/unit/runner/AgentWorkerProcess.test.ts
  --reporter=dot`): passed 3 files and 13 tests.
- Final `npm run typecheck`: passed.
- Final `npm run build -- --pretty false`: passed.
- Final `npm run lint`: passed.
- Final `npm ls llm --depth=0` and public `llm` import probe for `complete`, `REQUEST_SCHEMA`, and
  `RESPONSE_SCHEMA`: passed.
- Final Docker image build: `docker build -f docker/vector/Dockerfile -t
  vector-runtime:b0057-c02-runtime-modes .` passed; the image compiled the worker, resolved the
  exact lockfile dependency through `npm ci`, and exported successfully with image digest
  `sha256:70f174ab1816f0a1faa6dc9fc92c95a124f7db48fbb13c3d1ab96784cbf4333b`.

### Limitations and non-claims

The adapter is a standalone provider boundary in this step. B0057-02 will compose AgentWork
prompts, schemas, and trusted files; B0057-03 will connect normalized results to the lease and
materialization lifecycle. No live provider call, AgentWork materialization, lease recovery, or
provider-backed operational evidence is claimed here. The full suite remains non-green because
its PostgreSQL integration tests were run without the required bespoke fixture; B0057-04 owns
the later fresh integration/recovery gate. The standalone `AgentWorkerExecutionMode` helper is
now integrated with
`AgentWorkerRuntimeFactory`; compatibility construction is explicit and structured-completion
selection fails closed until later B0057 steps implement it. Fresh worker, live provider,
AgentWork materialization, and recovery evidence remain unproven. The B0056 dossier remains
separate and blocked.

### Commit

`B0057-C02-followup: Integrate worker-factory execution modes`

The original implementation was introduced by commit `91879c52bc396f83d8ca7553f485036f12e0c5b1`.
This follow-up owns the runtime-factory execution-mode integration and its focused regression
tests. The earlier response-envelope hardening remains in
`e50c3ab0ae77cc38f7a77b1de8c5d9497ed46e8b`; it is not duplicated here. The unrelated ambient
PostgreSQL integration failure is retained as a later fresh-fixture limitation. The bounded
B0057-01 scope is proven; no completion claim is made for B0057-02 through B0057-04.
