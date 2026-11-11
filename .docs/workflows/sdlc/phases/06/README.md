# Phase 06 — Workflow-Backed Automatic Execution

**Status:** Complete — P6-01 through P6-11 are implemented and proven. The final gate's
strict fresh-process PostgreSQL/Git fixture proves policy-selected automatic dispatch,
isolated candidate capture, declared validation, automatic Phase 02 ingestion, bounded repair,
and candidate completion; Phase 07 review/revision and other deferred work remain out of scope.
**Predecessors:** [Phase 02 — Traceability and Evidence](../02/README.md) and the
[SDLC implementation plan](../../plan.md).
**Interlaced generic architecture:** [Workflow detailed design](../../../workflow/workflow_module_detailed_design.md) §57.
**Owner:** [Phase 06 implementation todo](./todo.md).

## Purpose and delivery boundary

Phase 06 proves the smallest useful automatic delivery path. SDLC is the first
reference provider for the generic Workflow control plane; it does not make Workflow
an SDLC-only subsystem. The generic W1–W6 capabilities are delivered in the ordered
SDLC ledger because they are only useful when proven against a real domain target.

```text
finalized planned commit
  → policy-selected dispatch eligibility
  → deterministic final handoff of its bounded execution package
  → durable workflow queue and lease
  → isolated external implementor with repository/tool feedback
  → candidate commit → runner-side Git/build/test capture
  → bounded repair feedback when validation fails
  → automatic Phase 02 observation ingestion
  → candidate completion
```

The first fixture is deliberately simple: one namespace, one repository, one exact
base revision, one small real source change, one declared real validation command, and
one active write-capable attempt for that repository/branch scope. Its selected policy
permits automatic dispatch without a human approval when deterministic hard gates pass.
Policies may instead require a human question, human approval, more design, a smaller
planned commit, or remain blocked; attributed inference signals may select escalation
only under declared thresholds. This proves the control/evidence path before broader
autonomous planning/decomposition increases task ambiguity.

## Authority and execution boundary

| Concern | Owner | Constraint |
| --- | --- | --- |
| Planned-commit, acceptance, clarification, readiness inputs, completion semantics | SDLC module | Uses generic public façades; no SQL, repository, or transaction handle. |
| Target projection, queue, attempts, leases, context-bundle lifecycle, recovery | Generic Workflow capability | Durable operational state is generic and PostgreSQL-backed; no in-memory queue is authoritative. |
| Planning/package synthesis | Focused planning roles or humans | May use attributed inference to propose designs, questions, and execution-package content; policy/review finalizes it. |
| Final handoff compilation | Deterministic compiler | Not an agent role; validates, redacts, budgets, and renders the finalized exact execution package plus attempt controls. |
| Worktree/container, model, tools, Git/build/test execution | External runner | Runner-mediated, policy-bounded, isolated repository access; no direct database access for the agent. |
| Evidence and acceptance | Phase 02 ingestion plus SDLC review/evidence policy | Agent assertions are untrusted observations until independently captured and ingested. |

An implementor may edit its assigned isolated repository and use approved build/test
tools. It reports structured progress, candidate commits, validation requests, and
blockers to its runner host, but cannot make a proof claim, approve its own work, or
directly mutate workflow state. The runner independently captures the assigned base,
candidate OID/diff, command outcomes, and post-run snapshot. It uses its authenticated,
lease-scoped protocol access to automatically submit workflow updates and existing
Phase 02 ingestion receipts; the agent never needs PostgreSQL credentials.

## Deterministic versus inferred work

The following are deterministic and auditable: authority checks, selected-policy
evaluation, hard readiness blocks, freshness/invalidation, queue ordering, claim/lease
ownership, final-handoff validation/redaction/budgeting, external-effect state, runner
capture, and acceptance policy evaluation. Focused planning roles may infer plans,
decompositions, designs, questions, and execution-package content. Every inference
retains producer/profile/version, bounded inputs, uncertainty, and policy/review
disposition; it never overrides a hard block or becomes evidence without independent
observation.

Semantic retrieval may enrich context only under declared bounded policy; it cannot
select a required rule, satisfy a missing artifact, answer a question, approve work,
or prove execution.

## Explicit non-goals

- Autonomous decomposition, exploration, review/revision, and clarification
  automation; these are Phase 07 work after the happy path is proven.
- Multiple concurrent write-capable attempts in one repository, automatic merge/push,
  deployment, conflict resolution, multi-repository execution, and worker-fleet HTTP
  transport.
- A built-in LLM provider, secret manager, arbitrary shell executor, browser, or
  source-control authority inside Vector.
- Treating a model response, process exit, branch name, rendered prompt, semantic
  score, or summarizer commentary as proof.

Phase 06 is complete only when a strict fresh-process operator fixture proves that a
simple SDLC planned commit, eligible for auto-dispatch under its exact selected policy,
real declared validation result, idempotent/recoverable result submission, and that no
external implementor, committed as an observed candidate, validated by runner-controlled
commands, automatically ingested through Phase 02, and transitioned to **candidate
completion**. A separate bounded repair fixture must prove candidate commit history and
sanitized validation feedback without repeating an unknown external effect. Both fixtures
must prove exact policy/context/snapshot provenance, idempotent/recoverable result
submission, and that no agent assertion alone becomes Git, test, review, approval, or
completion evidence.

## Artifact map

| Document | Purpose |
| --- | --- |
| [todo.md](./todo.md) | Authoritative ordered Phase 06 delivery and evidence ledger. |
| [steps/](./steps/README.md) | One agent-executable prompt per ledger row. |
| [domain-model.md](./domain-model.md) | SDLC records, authority, and planned-commit semantics. |
| [readiness-and-chunking.md](./readiness-and-chunking.md) | Deterministic readiness and invalidation policy. |
| [instructions-and-prompts.md](./instructions-and-prompts.md) | Instruction selection and deterministic context compilation. |
| [data-flows.md](./data-flows.md) | Queue-to-runner-to-Phase-02-ingestion flow. |
| [audit-matrix.md](./audit-matrix.md) | Implemented Phase 06 operator-proof contract and audit ownership. |
| [Phase 07](../07/README.md) | Review/revision, human unblocking, focused agent roles, and observability follow-on. |