# Phase 08 Implementation Steps — Durable Agent Roles, Tool APIs, and Workflow-Backed Hello World

This directory will turn each row of [../todo.md](../todo.md) into one standalone,
agent-executable implementation prompt. This prompt batch contains P8-01 through P8-20. The ledger is authoritative: a prompt may add
implementation detail and evidence guidance but cannot expand Phase 08 scope or mark a capability
proven without the ledger's named evidence.

Phase 08 preserves three boundaries throughout:

1. **Generic Workflow/core** owns domain-neutral durable coordination: profile and worker registration, capability matching, queue/lease/attempt state, and public runner DTOs.
2. **Trusted domain modules** own role vocabulary, semantic target/readiness/package policy, and later role-tool descriptors. A module uses generic facades and generic records; it never owns a migration, a private table, a raw transaction, or raw database credentials.
3. **The external runner** owns model sessions, tools, isolated worktrees, Git/build/test execution, and host-observed facts. Agent claims are never Workflow, human, or Phase 02 authority.

Refresh `.docs/current-task/{todo,notes,review}.md` before every step under the [process skill](../../../../../../.cline/skills/process/SKILL.md). Start each step by rereading its ledger row, this index, its predecessor evidence, and the source it modifies. Update the step's current-task status to `implemented-unproven` after edits; mark it `proven` only after fresh named evidence and a scoped commit. A failed audit, absent database fixture, or unrelated aggregate failure must be recorded honestly rather than silently skipped.

Every durable fixture must use generated IDs, a dedicated PostgreSQL namespace/database setup as applicable, explicit teardown, and an absence check. Every rejected mutation needs a named read-after-rejection non-persistence assertion. Run `git diff --check` before committing and do not stage unrelated automation prototype changes.

## Execution order for this batch

| Order | Step | Workflow mapping | Depends on |
| --- | --- | --- | --- |
| 1 | [P8-01](./P8-01-decisions-and-closed-terms.md) | cross-cutting contracts | Phase 07 evidence and Phase 08 ledger |
| 2 | [P8-02](./P8-02-bounded-command-provenance-and-intake.md) | SDLC bounded intake | P8-01 |
| 3 | [P8-03](./P8-03-versioned-profile-role-and-capability-declarations.md) | Workflow §§5–6, 13, 46–47 | P8-01 |
| 4 | [P8-04](./P8-04-worker-registration-and-capability-grants.md) | Workflow §§21–22, 46–47, 53–54 | P8-03 |
| 5 | [P8-05](./P8-05-capability-aware-claim-selection.md) | Workflow §§5–6, 21–22, 46–47 | P8-03, P8-04; existing P6 queue/lease proof |
| 6 | [P8-06](./P8-06-durable-wait-and-attempt-condition-linkage.md) | Workflow §§35–37, 53–55 | P8-01 through P8-05 |
| 7 | [P8-07](./P8-07-sdlc-role-profiles-clarification-target-and-successor-packages.md) | SDLC role/target semantics | P8-02, P8-03, P8-05 |
| 8 | [P8-08](./P8-08-bounded-durable-reconciliation.md) | Workflow §§16–18, 35–36, 51–53 | P8-07 |
| 9 | [P8-09](./P8-09-generic-runner-control-facade.md) | Workflow §§21–24, 46–47, 53–55 | P8-04 through P8-06, P8-08 |
| 10 | [P8-10](./P8-10-trusted-declarative-domain-agent-tool-definitions.md) | Trusted module/tool admission | P8-03, P8-07 |
| 11 | [P8-11](./P8-11-attempt-bound-tool-manifest-and-pull-worker.md) | attempt manifest and external pull | P8-05, P8-08, P8-09, P8-10 |
| 12 | [P8-12](./P8-12-restricted-cline-tools-and-heartbeats.md) | restricted session and liveness | P8-11 |
| 13 | [P8-13](./P8-13-agent-proposed-clarification-inbox-and-wait.md) | agent question, inbox, wait | P8-06, P8-07, P8-11, P8-12 |
| 14 | [P8-14](./P8-14-human-answer-successor-condition-and-requeue.md) | human answer and successor resume | P8-08, P8-11, P8-13 |
| 15 | [P8-15](./P8-15-host-observed-isolated-execution-and-phase2-ingestion.md) | host execution and Phase 02 bridge | P8-12, P8-14; P6 runner/ingestion proof |
| 16 | [P8-16](./P8-16-worker-terminal-disposition-and-crash-recovery.md) | terminal/recovery disposition | P8-06, P8-09, P8-12, P8-15 |
| 17 | [P8-17](./P8-17-independent-review-target-and-dispatch.md) | independent review dispatch | P8-03–P8-08, P8-15, P8-16 |
| 18 | [P8-18](./P8-18-persistent-real-agent-javascript-hello-world.md) | real-agent JavaScript reference proof | P8-01–P8-17 |
| 19 | [P8-19](./P8-19-persistent-real-agent-python-hello-world.md) | independent real-agent Python proof | P8-01–P8-18 |
| 20 | [P8-20](./P8-20-audit-matrix-and-final-gate.md) | Phase 08 audit matrix/final gate | P8-01–P8-19 |

P8-20 is evidence-only final-gate work. It must not implement missing runtime capabilities or promote deferred transport,
session-continuation, fleet, notification, deployment, arbitrary enqueue, or general-language features. Any discovered
gap returns to its owning P8 row before Phase 08 can be promoted.
