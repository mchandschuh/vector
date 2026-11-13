# B0056 — Make Workflow and AgentWork contracts domain agnostic
## STATUS: IN_PROGRESS

## Objective

Remove SDLC, Git, repository, code-execution, and Phase 02 assumptions from the generic
Workflow and AgentWork contract layers. Preserve durable coordination, provider, worker,
and materialization boundaries while allowing any trusted domain module to contribute
workflow-addressable records and AgentWork definitions.

B0056 is a contract and runtime migration, not an intake implementation. Its primary
outcome is that a non-SDLC module can use the same target, readiness, queue, lease,
context, runner, and AgentWork infrastructure without fabricating repository or branch
values and without adopting SDLC candidate/evidence vocabulary.

## Defect

The current generic contracts contain domain-specific assumptions:

- `WorkflowTarget` requires `repositoryScope.repository` and `repositoryScope.branch`.
- Generic persistence, queue reconstruction, context bundles, and runner receipts persist
  repository/branch columns and expose repository scope.
- Readiness outcomes include SDLC concepts such as `needs-more-design` and
  `needs-smaller-planned-commit`.
- Candidate completion contracts use `candidate`, `snapshot`, `run`, and `result` concepts
  associated with SDLC/Phase 02 evidence ingestion.
- AgentWork freshness and workspace policies include `rebase-required`, repository
  workspaces, and writable worktrees.
- Context contracts use prompt/package terminology that is narrower than generic bounded
  execution context.
- The generic layer does not provide a provider-neutral execution scope for data, intake,
  research, personal, maintenance, or future domains.

These assumptions prevent correct queuing of arbitrary data-scoped work. Repository and
branch values must not be invented to satisfy the current target contract.

## Scope

B0056 will:

- establish a green unit/audit baseline before research begins;
- inventory every affected contract, implementation, migration, fixture, and adapter;
- require research findings to update later implementation steps with exact changes,
  replacements, compatibility work, and re-implementation obligations;
- define a generic execution scope and exact target identity model;
- remove or generalize repository, Git, code, SDLC, and Phase 02 vocabulary from generic
  Workflow and AgentWork contracts;
- migrate registration, readiness, projection, queue, attempt, lease, context, and worker
  persistence without losing idempotency or token fencing;
- generalize worker manifests, resource requirements, context digests, and external-effect
  observations;
- preserve SDLC behavior through module-owned providers and adapters;
- prove a synthetic non-SDLC/data-scoped module can use the same infrastructure; and
- document compatibility, migration, rollback, teardown, and evidence boundaries.

## Explicit non-goals

- No intake module, raw intake schema, route-proposal schema, or personal-domain behavior.
- No fabricated repository, branch, worktree, commit, snapshot, or Phase 02 receipt for
  data-scoped records.
- No removal of exact record-version identity, provider versioning, provenance,
  idempotency, readiness ownership, leases, worker authority, or deterministic ordering.
- No generic core branch for `intake`, `personal`, `research`, `sdlc`, or another module ID.
- No arbitrary agent mutation authority; agents still propose bounded outputs and trusted
  materializers still validate and persist destination records.
- No transport redesign beyond DTO/manifest changes required by the generic contracts.
- No deletion of SDLC capabilities; repository/Git/candidate behavior remains available in
  SDLC-owned providers and adapters where semantically required.

## Contract-removal policy

1. Remove fields and enum members whose meaning is inherently SDLC, Git, repository, code,
   candidate, snapshot, run, result, planned-commit, or Phase 02 specific.
2. Generalize fields that represent a real cross-domain capability but use narrow names,
   such as prompt rendering, workspace modes, package references, or external effects.
3. Preserve opaque provider/module contribution data when core does not interpret it.
4. Move SDLC semantics into SDLC target/readiness/context/materialization providers, the
   runner adapter, and the Phase 02 bridge.
5. Preserve compatibility only through explicit versioned adapters or migrations; do not
   retain repository requirements in the generic contract merely to avoid updating callers.

## Research-to-implementation handoff

Steps B0056-02 through B0056-11 are research steps. Each must update the later relevant
B0056 step files before completion, adding:

- affected source files, migrations, fixtures, and persistence objects;
- exact fields/types/enums to remove, rename, retain, or re-implement;
- replacement DTO shapes and identity/equality rules;
- compatibility adapters, backfills, migration guards, and rollback work;
- tests and audits that must be added or rewritten;
- unresolved risks, blockers, and required evidence; and
- a link from each finding to the later step that owns the remediation.

B0056-12 consolidates those updates into the implementation baseline. No implementation
step may silently discard a research finding; if research changes scope, the owning later
step must be revised before coding begins.

## Test-gate policy

Every implementation step has a focused test requirement and a mandatory validation/commit
requirement. Dedicated gate steps after each implementation group run all unit tests and
all applicable audit suites, fix failures, rerun failed commands, and commit the fixes
before the next group begins. A focused test does not substitute for a group gate, full
suite, persistence evidence, or operator audit.

The first step establishes the baseline by running the repository's authoritative unit and
audit commands and fixing existing failures before research begins. If infrastructure or
credentials block a command, the step records the exact command, output, owner, and next
action rather than claiming a green baseline.

## Ordered steps

The complete ordered step listing is the set of `B0056-NN` files under `steps/`. The
following groups define the required progression:

- B0056-01: baseline.
- B0056-02 through B0056-11: research and impact tracing.
- B0056-12 through B0056-15: consolidated design.
- B0056-16 through B0056-19: target and registration implementation plus gate.
- B0056-20 through B0056-23: readiness and projection implementation plus gate.
- B0056-24 through B0056-27: queue, attempt, and lease implementation plus gate.
- B0056-28 through B0056-33: context, worker, and manifest implementation plus gate.
- B0056-34 through B0056-37: execution observation and completion implementation plus gate.
- B0056-38 through B0056-42: AgentWork implementation plus gate.
- B0056-43 through B0056-47: SDLC adaptation plus gate.
- B0056-48 through B0056-51: compatibility and persistence migration plus gate.
- B0056-52 through B0056-55: cross-domain portability plus gate.
- B0056-56 through B0056-60: final verification and closure.

## Dependencies

- Existing Workflow and AgentWork implementation under `/home/michael/src/personal/vector/src/core/`.
- Generic module contribution contracts under `/home/michael/src/personal/vector/src/core/modules/`.
- SDLC providers and adapters under `/home/michael/src/personal/vector/modules/sdlc/`.
- Existing Workflow PostgreSQL migrations and storage repositories.
- B0053 server/worker runtime and control protocol.
- B0054 product/intake direction and B0055 personal-module boundary.
- Existing workflow, AgentWork, module portability, PostgreSQL, and runtime tests.

## Completion gate

B0056 is complete only when final verification proves that generic Workflow and AgentWork
contracts contain no mandatory SDLC/Git/repository/code assumptions, SDLC behavior remains
available through module-owned adapters, a data-scoped non-SDLC provider can queue and
execute without fabricated repository values, all required unit/audit gates pass,
migrations/restarts preserve durable state, and all generated fixtures are absent.

## Current status

B0056 implementation is in progress. B0056-01 repaired the stale direct-CLI audit boundary
introduced by B0053, corrected deterministic unit/audit expectation drift, registered the
previously omitted `habits_module_test.js` audit, and added the managed disposable PostgreSQL
plus public/control HTTP test boundary. The authoritative managed suite is green on a fresh
prepared PostgreSQL database: 387 files passed, 1 skipped; 1,845 tests passed, 4 skipped.
The fresh strict aggregate also used the managed HTTP server and verified PostgreSQL teardown,
but remains unproven: 179 audits were selected, 159 passed, 18 failed, and 2 promotion gates
were blocked. Later B0056 research steps must not begin yet.

The pre-existing `/home/michael/src/personal/vector/compose.yaml` modification is unrelated
and must not be staged by B0056.