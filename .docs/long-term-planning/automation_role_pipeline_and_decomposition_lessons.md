# Direct automation role pipeline and plan decomposition lessons

**Date:** 2026-09-12
**Context:** Replacing the combined `automation/step_iterator.js` plan → memory-dump → ACT loop with direct in-process planner, problem-decomposer, and sequential implementor roles.

## Adopted shape

```text
planner → planner-memory-dump manifest
        → problem_decomposer → 1..n ACT-memory-dump manifests
        → sequential implementors → implementor-result manifests
```

The orchestrator constructs each role class directly through the task registry;
roles are not shell or Node child processes. `InProcessTaskSupervisor` supplies
the common cancellation/lifecycle contract through `AbortController` while
preserving a direct result object for validation.

## Why the boundaries matter

1. **Planning and implementation are different authority boundaries.** The
   planner can use plan-mode investigation but never starts ACT. The
   decomposer is tools-disabled and read-only. The implementor is the only
   write-capable role.
2. **A memory dump is a handoff artifact, not ambient session state.** Each
   handoff records a version, repository-contained path, exact UTF-8 byte
   count, and SHA-256 digest. Consumers re-read and validate the file rather
   than trusting model-produced metadata.
3. **Byte size is deterministic routing data, not complexity.** UTF-8 bytes
   provide a stable threshold for context-budget routing, including multibyte
   characters. A one-package fast path applies only when the source dump fits
   both the decomposition trigger and the per-ACT handoff bound; otherwise it
   is decomposed. Semantic decomposition is still a model judgment, and a
   small dump may be conceptually difficult.
4. **Never solve a large plan by blind text slicing.** The decomposer produces
   semantically coherent packages with an objective, an explicit bounded ACT
   handoff, dependency IDs, sequence, and exactly one finalization package.
   Invalid IDs, forward dependencies, duplicate sequence numbers, missing or
   multiple finalizers, digest mismatch, path escape, and oversize handoffs
   fail closed.
5. **Shared checkouts demand sequential implementors.** Concurrent agents can
   race on source edits, task ledgers, Git commits, and integration resources.
   The pipeline permits only one active direct role and runs package N+1 only
   after N's successful terminal result.
6. **Step closure remains evidence-bound.** Intermediate packages are
   forbidden from emitting a closed `STEP_RESULT`, editing the ledger closure,
   or creating the final commit. The pipeline accepts closure only when the
   final package reports the closed trailer and the ledger changed from
   unchecked to checked.
7. **Skills are immutable role policy, not an optional agent action.** The
   host resolves, content-addresses, and injects the base `pipeline.agent`
   skill set into every direct role. A stage can override scalar model policy
   or replace extra skills, but the process skill remains mandatory. This is
   essential for the tools-disabled decomposer, which cannot safely depend on
   calling a skills tool at runtime.

## Future constraints

Parallel execution requires explicit worktree/branch ownership, merge and
conflict policy, test-resource isolation, durable workflow provenance, and a
review/gate model for independently produced changes. This automation change
does not implement Phase 06; its role/chunking design remains a reference
boundary, not runtime authority.