# B0058-01 — Centralize common AgentWork event matching

## Objective

Move deterministic AgentWork event matching and source-reference selection into a reusable
core service while preserving the exact current journal semantics and definition bounds.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/.docs/current-task/todo.md`
- `/home/michael/src/personal/vector/.docs/current-task/notes.md`
- `/home/michael/src/personal/vector/.docs/current-task/review.md`
- `/home/michael/src/personal/vector/src/core/agentWork/batchCoordinator.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/contracts.ts`
- `/home/michael/src/personal/vector/src/core/journal/GraphChangeJournal.ts`
- `/home/michael/src/personal/vector/src/server/agentWorkReadinessCycle.ts`
- `/home/michael/src/personal/vector/src/core/storage/RecordService.ts`
- Representative SDLC AgentWork definitions and target providers.

## Design

- Match only the event kinds explicitly declared by the definition.
- Preserve the fact that version 1 emits `record-created` only and later versions emit
  `record-version-created` only.
- Apply logical-type and predicate filters before provider invocation.
- Produce exact, namespace-qualified source refs, deduplicate deterministically, enforce
  `maxTargetsPerSourceChange`, and construct stable source idempotency keys.
- Keep custom target discovery as an explicit trusted extension for domains whose source refs
  cannot be derived from the changed record/relationship alone.

## Implement

- Add a domain-neutral matcher/source-selector contract and core implementation.
- Refactor `AgentWorkReadinessCycle`/discovery planning to use it.
- Preserve the existing descriptor compatibility shape while allowing later B0058 YAML loading.
- Add no semantic readiness decisions and no module-ID branches.

## Test

- Record-created version 1 matches only `record-created`.
- Record-version-created version 2+ matches only its event.
- Relationship predicate filtering, namespace filtering, logical-type filtering, source
  deduplication, max-target bounds, and stable idempotency keys.
- Negative tests for malformed refs, unsupported events, cross-namespace sources, and custom
  discovery overrun.
- Run focused AgentWork tests, typecheck, build, and `git diff --check`.

## Review

- Confirm no duplicate synthetic version-1 event is emitted.
- Confirm modules still own custom source semantics.
- Confirm a matcher cannot queue a target without the normal readiness/projection path.

## Commit

`B0058-C02: Centralize common AgentWork event matching`

## Completion record

Record exact tests, compatibility findings, and commit hash. Do not add YAML parsing or
semantic readiness in this step.
