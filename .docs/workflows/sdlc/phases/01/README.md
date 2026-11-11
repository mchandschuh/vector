# Phase 1 — Minimal Useful Topology

**Parent plan:** [SDLC module implementation plan](../../plan.md)  
**Decisions:** [D4–D8](../../../../decisions.md)  
**Status:** Design documentation

## Purpose

Phase 1 establishes the core module runtime, persistent module installation,
permissive relationship-definition governance, transactional graph validation, and
the first SDLC record/predicate catalog. It delivers direct governed relationships;
assertion-backed evidence, bitemporality, and federation semantics are deliberately
deferred.

## Domain-neutral core boundary

The core runtime provides reusable module loading, installation, schema/policy
resolution, transaction-aware validation, command contribution, and audit extension
points. It contains no SDLC type, predicate, command-family, or validator dispatch.
The SDLC package is the first reference module; any conforming domain module must be
installable with its own manifest, schemas, policies, commands, validators, and audit
rules **without modifying production core Vector code**.

## Artifact map

| Document | Purpose |
|---|---|
| [interfaces.md](./interfaces.md) | Existing contracts, proposed TypeScript interfaces, ownership, service dependencies |
| [persistence.md](./persistence.md) | Durable records/projections, migration, indexes, legacy handling |
| [validation.md](./validation.md) | Definition resolution, post-write/pre-commit validation, errors and warnings |
| [audit-matrix.md](./audit-matrix.md) | Normative stable audit-rule IDs, ownership, timing, result shape, and evidence/status |
| [data_flows.md](./data_flows.md) | Startup, installation, relation mutation, rollback, and audit flows |
| [commands.md](./commands.md) | CLI grammar, normalized inputs, output/error contracts |
| [schemas/](./schemas/README.md) | Core and SDLC JSON Schema drafts and catalog conventions |
| [relationship-catalog.md](./relationship-catalog.md) | Complete record/predicate catalog, semantic families, endpoint policy, and fixtures |
| [test-plan.md](./test-plan.md) | Unit, integration, CLI, feature-audit coverage and phase gate |
| [domain-module-development skill](../../../../.cline/skills/domain-module-development/SKILL.md) | Permanent domain-neutral module ownership and colocated test convention |

## In scope

1. Core `VdbDomainModule` runtime and trusted-source loading.
2. Persistent `module-installation` records and active relationship-definition
   projection.
3. Core `relationship-type-definition` and future-compatible
   `relationship-assertion` schemas.
4. Definition resolution: namespace predicate → namespace default → core default.
5. Transaction-visible core/module validation for relationship writes.
6. SDLC direct record schemas and direct predicate constraints, including recursive
   `work-item --decomposes--> work-item`.
7. Core `module` and module-provided `sdlc` CLI command contracts.

## Explicitly deferred

- immutable execution evidence and snapshot capture (Phase 2);
- assertion-backed mutation behavior (Phase 2);
- carry-forward state machine, valid/transaction time, and projections (Phase 3);
- cross-namespace mutation and authorization enforcement (Phase 4);
- semantic/hybrid retrieval optimization (later phase).

## Implementation order

1. Interfaces and transaction-aware service boundary.
2. Persistence migrations and core schemas.
3. Module discovery/loading and installation service.
4. Definition resolution and transactional validators.
5. Generic command integration, then SDLC command facades.
6. SDLC schemas and predicate definitions.
7. Tests, strict feature audit, and Phase 1 gate review.

## Phase gate

The phase is complete only when persisted module metadata reloads trusted modules;
installation is atomic/idempotent; the permissive default still accepts generic
relationships; governed endpoint/cardinality/cycle violations roll back; and a
request → requirement → decision → work → artifact → test chain can be created and
audited.
