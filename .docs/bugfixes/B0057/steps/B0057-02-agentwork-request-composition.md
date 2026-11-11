# B0057-02 — Compose schemas, prompts, and trusted files for ILlmProvider

## Objective

Carry the exact AgentWork task, system prompt, task schema, output schema, and approved
reference-file descriptors into the `ILlmProvider` request while preserving module-release
and context provenance.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/steps/B0057-01-provider-boundary-and-dependency.md`
- `/home/michael/src/personal/vector/src/core/agentWork/contracts.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/contextPlanner.ts`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowAttemptManifestService.ts`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowContextService.ts`
- `/home/michael/src/personal/vector/src/core/modules/moduleIdentity.ts`
- `/home/michael/src/personal/vector/src/core/modules/NodeModuleLoader.ts`
- `/home/michael/src/github/llm/src/types.ts`
- `/home/michael/src/github/llm/src/prompt.ts`
- `/home/michael/src/github/llm/src/source.ts`

## Design

- Extend the generic AgentWork contribution/descriptor only with serializable, bounded
  metadata needed to construct an LLM request.
- Preserve executable context/prompt factories as trusted module components. The descriptor
  must contain component IDs, schema values/digests, and file-reference metadata, not function
  bodies or arbitrary paths.
- Resolve file references against the exact verified module release or an explicitly approved
  read-only root. Reject traversal, symlink escape, forbidden names, oversized files, invalid
  MIME types, and undeclared files.
- Include the exact context/input digest and selection watermark in task data or request
  provenance so a model cannot be given an unbound prompt.
- Keep `outputSchema` distinct from the provider response envelope. The provider package
  validates the LLM output contract; Vector then validates the AgentWork output contract.

## Implement

- Add the descriptor/component fields and admission validation needed for task schema and
  trusted reference-file declarations.
- Update manifest/request composition to invoke the exact admitted context, system-prompt,
  and prompt components for one claimed attempt.
- Add bounded file resolution/content loading through the provider package's public API or a
  Vector-owned equivalent that preserves the same safety rules.
- Ensure the manifest/digest contains only safe metadata and digests; do not persist rendered
  prompt or file contents.
- Preserve compatibility for definitions that do not declare the new structured-completion
  fields.

## Test

- Unit-test descriptor admission for valid/invalid schemas, component IDs, file metadata,
  traversal/symlink/forbidden-file rejection, size/MIME limits, and digest stability.
- Unit-test one exact attempt producing the expected `ILlmProvider` request with one bounded
  task and ordered files.
- Prove a changed target/context/module release changes provenance and cannot reuse the old
  request identity.
- Prove an old Cline-compatible definition remains composable without the new fields.
- Run affected tests, `npm run typecheck`, `npm run build`, and `git diff --check`.

## Review

- Confirm module code cannot select arbitrary host files or escape the verified module source.
- Confirm schema contents are bounded and immutable for the request.
- Confirm task/system prompt/file content is transient and absent from durable receipts/logs.
- Confirm no habits or scoring vocabulary is introduced into core.

## Commit

`B0057-C03: Compose bounded AgentWork requests for ILlmProvider`

## Completion record

Record exact request/manifest tests, security-boundary checks, build results, and the commit
hash. Provider-backed evidence is not required unless explicitly authorized by the step's
operator, and must not be implied by injected-provider tests.
