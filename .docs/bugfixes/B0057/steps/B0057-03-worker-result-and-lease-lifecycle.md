# B0057-03 — Connect structured provider results to the fenced worker lifecycle

## Objective

Make one `ILlmProvider` completion produce a bounded normalized AgentWork result that is
validated before trusted materialization and that completes, fails, retries, or expires the
existing lease correctly.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/steps/B0057-01-provider-boundary-and-dependency.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/steps/B0057-02-agentwork-request-composition.md`
- `/home/michael/src/personal/vector/src/runner/AgentWorkerProcess.ts`
- `/home/michael/src/personal/vector/src/runner/WorkerControlClient.ts`
- `/home/michael/src/personal/vector/src/server/workerControlProtocol.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/finalOutput.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/materialization.ts`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowLeaseService.ts`
- `/home/michael/src/personal/vector/src/core/workflow/PostgresWorkflowAttemptRepository.ts`

## Design

- One worker attempt invokes one bounded completion for the exact claimed target.
- Provider success is not materialization authority. The result must pass the provider
  envelope/schema, AgentWork output normalization, trusted definition validation, and trusted
  materialization before the attempt is completed as successful.
- Provider failure, invalid output, context failure, stale lease, and materialization failure
  have distinct bounded dispositions. Do not mark a lease complete merely because the provider
  returned text.
- Heartbeats remain active during provider execution and materialization; all completion,
  failure, release, and retry operations remain token-fenced and idempotent.
- The worker must never accept a result for a different target, definition, module release,
  context digest, or attempt ID.

## Implement

- Add the structured completion path to the worker lifecycle established by B0057-01/02.
- Use the existing final-output normalizer or a generic extension of it; do not duplicate
  JSON-schema validation in a domain-specific worker.
- Connect accepted output to the existing trusted AgentWork validator/materializer interfaces.
- Preserve bounded error mapping and sanitized worker status diagnostics.
- Add compatibility tests for existing Cline/tool attempts and ensure their terminal states
  remain unchanged.

## Test

- Inject provider results for success, provider error, invalid JSON, output-schema failure,
  AgentWork validation rejection, materialization rejection, stale lease, and heartbeat loss.
- Prove exactly one completion/failure operation is recorded for retries of the same attempt.
- Prove an expired lease cannot materialize and a replacement worker can claim/retry safely.
- Prove raw output, task data, files, credentials, and prompts do not appear in durable rows
  or bounded diagnostics.
- Run focused worker/lease/materialization tests, `npm run typecheck`, `npm run build`, and
  applicable fresh PostgreSQL integration tests.

## Review

- Confirm the lease is not completed before trusted materialization succeeds.
- Confirm failed or invalid attempts cannot write domain records.
- Confirm the model has no direct storage, queue, lease, or transaction authority.
- Confirm multiple workers can continue claiming different targets concurrently; this step
  must not introduce global AgentWork serialization.

## Commit

`B0057-C04: Fence ILlmProvider results through AgentWork execution`

## Completion record

Record focused and integration evidence, the exact lifecycle disposition matrix, any live
provider limitation, and the commit hash. Do not implement a habits materializer here.
