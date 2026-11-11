# Phase 06 Decision Register

`P6-D1` through `P6-D7` were adopted by
[D13](../../../../decisions.md#d13--phase-06-workflowsdlc-automatic-execution-is-interlaced-policy-gated-and-runner-observed)
on 2026-09-15. This register is the detailed implementation baseline; its
machine-readable owner/constraint mapping is
[decision-adoption.json](./decision-adoption.json). No Phase 06 runtime
capability is available until its owning ledger item is implemented and proven.

## Adoption rule

Every Phase 06 implementation cites D13 and this register's relevant decision.
Generic Workflow state, APIs, migrations, and scheduler behavior remain
domain-neutral and core-owned. SDLC uses public façades only and never owns private
DDL. The runner mediates all implementor workspace/tool access; an implementor
assertion never becomes evidence, approval, or candidate completion without
independent runner capture and Phase 02 ingestion.

## P6-D1 — Interlaced generic Workflow and SDLC-provider ownership

Generic Workflow is cross-domain core infrastructure, while SDLC `planned-commit`
is its first reference target/provider. Workflow owns generic control state; SDLC
owns semantic readiness, completion interpretation, and domain policy through
public façades. A later domain module must be able to use the same contracts without
SDLC vocabulary, policy, or DDL.

## P6-D2 — Selected policy and deterministic hard-gate precedence

Deterministic prerequisite, freshness, redaction, budget, capability, and write-scope
blocks are evaluated before scores or inference. A selected exact policy chooses
auto-dispatch or escalation; universal human approval is not required. Inference is
attributed input with a declared threshold/disposition and cannot grant authority or
override a hard block.

## P6-D3 — Finalized package and deterministic final handoff

Planning may use attributed inference to produce package content. A finalized planned
commit embeds or exactly references that package. The final-handoff compiler validates,
resolves, redacts, budgets, and renders it deterministically without a model call or
intent re-synthesis; it is a compiler capability, not an agent role.

## P6-D4 — Durable generic Workflow control plane

Generic Workflow projections, queue, claims, attempts, leases, and recovery are
durable PostgreSQL operational state. Queue order is deterministic and no in-memory
queue is authoritative. Any necessary storage is a domain-neutral core migration;
modules cannot create or alter Workflow tables.

## P6-D5 — Isolated runner-mediated external execution

The runner host holds lease-scoped protocol authority, provisions one assigned
isolated workspace and approved tools, and independently observes execution. The
implementor can edit that workspace and report only to the host. It receives no raw
PostgreSQL credentials, cannot mutate workflow state directly, and cannot self-approve
or self-certify results.

## P6-D6 — Captured ingestion, repair, and candidate completion

The runner captures candidate history and actual validation outcomes, then automatically
submits observations through Phase 02 ingestion with source idempotency. An
`executed-not-recorded` outcome reconciles exact capture/ingestion without repeating an
unknown effect. Bounded sanitized failure feedback may create candidate `N+1`; prior
candidates remain immutable. Candidate completion requires the required durable,
independently captured receipts.

## P6-D7 — Phase 06/07 delivery boundary

Phase 06 proves W1–W6 through candidate completion for one narrow automatic path.
Phase 07 owns independent review/revision, accept/revise, human unblocking, focused
planning/decomposition roles, and extended observability. W8 and broad W9/W10 remain
deferred until the Phase 06 reference path is proven.

## Open questions retained

- Exact runner transport, authentication, and capability-rotation protocol.
- Exact worktree/container isolation mechanism and host-level enforcement.
- Exact generic Workflow operational-schema normalization, migration sequencing,
  indexes, recovery retention, and reconciliation schedule.