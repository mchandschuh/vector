# Phase 2 — Traceability and Evidence

**Parent:** [SDLC implementation plan](../../plan.md) §7 · [research roadmap](../../sdlc_deep_research.md#182-phase-2-traceability-and-evidence)  
**Predecessor:** [completed Phase 1](../01/README.md)  
**Status:** Implemented and operator-proven; retained as the Phase 02 contract and
evidence record. Phase 03 temporal lifecycle behavior remains proposed.

## Purpose
Phase 2 turns Phase 1's navigable current-state graph into an evidence-bearing software-development model. It records immutable execution, result, review, attestation, Git observation, and code-snapshot facts; binds consequential claims to exact record versions and exact snapshots; and exposes lifecycle-native workflows suitable for coding agents.

The phase gate is deliberately narrow: a clean or dirty execution/review can be reconstructed exactly, and its result cannot be presented as proof for an unrelated requirement version or code state.

## Inherited Phase 1 foundation
Phase 1 already provides trusted module installation/reload, catalog-owned schemas and policies, atomic schema/policy activation, versioned records, exact endpoint provenance for direct edges, generic transaction-aware validation, bounded context, audit orchestration, JSONL, command-file/dry-run parity, and strict operator proof. Phase 2 extends these seams; it does not replace them.

## Non-negotiable boundary
| Core platform owns | SDLC module owns |
|---|---|
| Generic immutable assertion storage/services; qualified version refs; atomic declarative multi-artifact plans; content-digest primitives; generic applicability result protocol; generic assertion read/export/import mechanics | SDLC schemas and predicates; Git/worktree capture adapters; run/build/test/review/evidence semantics; lifecycle commands; compound recipes; domain validators/audits; module fixtures/tests |

No production code under `src/core/` may switch on `sdlc`, a Git concept, an SDLC logical type, an outcome, or an SDLC predicate. Module commands receive public façades only—never SQL, PostgreSQL repositories, or transaction handles.

## Artifact map
| Document | Purpose |
|---|---|
| [interfaces.md](./interfaces.md) | Service contracts, ownership, atomic-plan boundary, applicability protocol |
| [decisions.md](./decisions.md) | Phase-specific architecture decisions pending project-log adoption |
| [domain-model.md](./domain-model.md) | Record/predicate catalog, identity and lifecycle semantics |
| [schemas/README.md](./schemas/README.md) | Normative promoted-record and policy schema contract |
| [evidence-model.md](./evidence-model.md) | Assertions, observed results, proof eligibility, staleness/dispute |
| [snapshot-model.md](./snapshot-model.md) | Clean/dirty Git and environment capture, privacy and verification |
| [persistence.md](./persistence.md) | Generic durable tables, indexes, migration and retention rules |
| [migrations.md](./migrations.md) | Physical DDL, indexes, replay, health, and rollback appendix |
| [privacy-retention.md](./privacy-retention.md) | Collection, authority, privacy, and retention policy |
| [data-flows.md](./data-flows.md) | Capture, ingest, review, convenience workflow, query and rollback flows |
| [commands.md](./commands.md) | Lifecycle-native CLI and machine/agent contracts |
| [examples.md](./examples.md) | Canonical clarification and ingestion examples |
| [agent-workflows.md](./agent-workflows.md) | End-to-end coding-agent interaction patterns and context checkpoints |
| [validation.md](./validation.md) | Core invariants, module rules, applicability and lifecycle gates |
| [audit-matrix.md](./audit-matrix.md) | Stable Phase 2 audit rules and ownership |
| [test-plan.md](./test-plan.md) | Unit/integration/operator evidence and gold fixtures |
| [todo.md](./todo.md) | Authoritative ordered implementation checklist and phase gate |

## Reading and capability order

Read the package in this order: this overview and [decisions](./decisions.md), then
[interfaces](./interfaces.md), [domain model](./domain-model.md), and
[schemas](./schemas/README.md); then the evidence/snapshot/privacy/validation contracts;
then persistence/migrations, flows, commands/examples/agent procedures, and finally the
audit/test/todo package.
The package documents the implemented Phase 02 contract and its retained design
rationale. An agent or operator must still confirm that a command is present in CLI
help and its definitions are `phase-2-enabled` before treating a particular example,
receipt, audit rule, or gate as runtime available. Phase 03 behavior cited here remains
unavailable until separately implemented and proven.

## In scope
- Promote contract-complete SDLC definitions for execution runs/results, reviews, evidence/attestations, code snapshots, Git commit projections, and ref observations.
- Generic core relationship assertions for consequential links with immutable definition and endpoint provenance.
- Snapshot capture for clean and dirty single-repository worktrees, including config/dependency/toolchain/environment digests and explicit exclusions.
- Run/build/test/review ingestion, outcome/finding records, evidence assertions, applicability evaluation, and stale/unsupported audits.
- Lifecycle-native commands and atomic convenience workflows for coding agents.
- Versioned clarification requests that let agents persist lists of user questions,
  affected artifacts, assumptions, and explicit planning/design gates while preserving
  answers and handoffs in the graph.
- Exact trace queries: what ran, against what, what it observed, what claim/version it supports or contradicts, and why it is or is not proof-eligible.

## Explicitly deferred
- Phase 3: valid/transaction time, assertion close/correct/supersede state machine, generic carry-forward, historical graph reconstruction, projection rebuild.
- Phase 4: multi-repository workspace snapshots, cross-namespace authorization, deployment/release federation, shared-library impact.
- Phase 5: semantic-link proposals, hybrid reranking, learned retrieval, cached context summaries.
- Automatic proof claims inferred solely from a passing process exit, branch name, file path, or semantic similarity.

## Phase gate
A strict fixture must capture both a clean commit and a dirty worktree, ingest passing/failing/skipped execution plus review evidence, reconstruct every snapshot input, and prove that evidence is eligible only for its exact declared test/script version, requirement/decision version, and snapshot. Reruns append new observations; no evidence carries to changed snapshots or record versions.
