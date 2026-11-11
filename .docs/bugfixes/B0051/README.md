# B0051 — Implement agent-safe aggregate SDLC commands
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Implement the next agent-facing SDLC command phase identified by the completed B0050
aggregate-blocker work. The phase must provide a bounded proposal-to-draft-to-review
workflow without widening agent, review, readiness, execution, evidence, or Workflow
authority.

The implementation is intentionally ordered as:

1. `sdlc aggregate validate`;
2. `sdlc aggregate plan`;
3. `sdlc repository bootstrap`;
4. `sdlc feature create`;
5. planning-capable `sdlc feature review`;
6. separate `sdlc feature finalize`;
7. `sdlc feature context`;
8. `sdlc feature readiness`;
9. `sdlc plan explain` and `sdlc reference resolve`;
10. `sdlc feature create-batch`, only after single-feature creation is proven.

This record is a design and implementation contract. At creation time no B0051 command
handler is implemented.

## Observed gap

B0050 completed the core and vocabulary prerequisites, but the requested aggregate command
surface is absent. The current repository has the following relevant foundations:

- `/home/michael/src/personal/vector/src/core/mutations/MutationPlanService.ts` accepts
  declarative plans and now supports preallocated symbolic payload references, but its
  public preview is currently limited to operation aliases and count;
- `/home/michael/src/personal/vector/modules/sdlc/src/AggregateCommandContract.mjs`
  defines the stable SDLC result/error envelope but is not wired into aggregate commands;
- `/home/michael/src/personal/vector/modules/sdlc/src/FeatureAggregatePolicy.mjs`
  defines exact product input, `contains` membership, nested requirement ownership, and
  rejection of new feature-level `productBoundary`, but no feature aggregate builder uses
  it;
- `/home/michael/src/personal/vector/modules/sdlc/src/ReleaseDeploymentMutationPlanBuilder.mjs`
  is the existing pure deterministic plan-builder precedent;
- `/home/michael/src/personal/vector/modules/sdlc/src/RequirementFinalizationService.mjs`
  and the architecture/test-case finalization services establish exact-reference,
  idempotency, immutable-successor, and human/policy authority patterns;
- existing context/readiness providers are bounded projections and explicitly do not grant
  approval, acceptance, execution, or Workflow authority;
- `/home/michael/src/personal/vector/modules/sdlc/src/ReviewCommands.mjs` is code-snapshot
  oriented, requires `reviewedSnapshot`, uses an incomplete reference shape, and does not
  create planning `reviewOf` assertions. It therefore needs a bounded planning extension,
  not merely a schema endpoint change.

## Research performed, in required order

### 1. `aggregate validate`

The command should be a read-only trusted aggregate-kind dispatcher. It must parse and
normalize a closed input document, resolve exact references, validate generated record
envelopes and relationship endpoints, reject authority fields and unsupported aliases, and
return structured JSON Pointer issues. It must not call `mutationPlans.execute`, allocate
durable IDs, write idempotency receipts, or mutate records/relationships.

The generic command adapter already validates a command's normalized `inputSchema`, but the
aggregate contract additionally needs stable aggregate issue codes, retryability, next
actions, and affected exact references. B0051 therefore treats structured aggregate issue
mapping as a prerequisite of this command, while keeping the generic core error vocabulary
domain-neutral.

### 2. `aggregate plan`

The command should compile a trusted aggregate kind into a deterministic semantic plan and
return a dry-run result. It must expose operation aliases/order, operation kinds, symbolic
dependencies, predicted logical identities, relationship effects, plan fingerprint, and
bounded warnings. It must not expose a generic arbitrary-plan execution capability.

The plan-builder remains pure and module-owned. Core mutation-plan validation/fingerprinting
remains the execution boundary. Physical record IDs must not be claimed when dry-run has not
allocated them.

### 3. `repository bootstrap` vertical slice

This is the first mutating vertical slice. It registers repository identity and optionally a
draft product boundary in one atomic mutation plan. A product payload that binds to the new
repository must use a nested `$planRef` and resolve to the preallocated exact repository
version. The command must not clone/init a repository, observe branches, capture snapshots,
create an application, or grant Workflow authority.

The current repository schema owns canonical URL and object format. Product schema owns the
product boundary and repository disposition. No unsupported repository-to-product edge may be
invented: the installed `contains` policy does not permit `repository -> product`.

### 4. `feature create`

The command creates draft/proposed artifacts only. It requires an exact current logical
`product` reference and emits:

```text
product --contains--> feature
feature --contains--> requirement
```

Requirements own nested acceptance criteria and invariants. Optional test-case/design
proposal artifacts must be separately schema-validated and remain drafts/proposals. The
command rejects feature-level `productBoundary`, approval/acceptance/finalization/execution/
evidence claims, duplicate logical IDs, duplicate nested IDs, and `decomposes` as ordinary
membership.

Before implementation, the feature aggregate builder must reconcile the currently compact
`FeatureAggregatePolicy` requirement shape with the installed requirement schema, which
requires `kind`, `status`, and at least one `acceptanceCriteria` entry.

### 5. Planning-capable `feature review`

Review remains an immutable observation. It may target exact planning references for
`product`, `feature`, `requirement`, `design-spec`, `planned-commit`, `test-case`, or
`work-item`, and may optionally retain a code-oriented exact snapshot. It must create
asserted `reviewOf` links for each reviewed target, preserve human authority for an approved
disposition, and never activate/finalize/approve the feature as a lifecycle mutation.

The existing `ReviewCommands.mjs` path must be replaced or extended through a bounded
mutation-plan path. Planning-only review must not require a code snapshot.

### 6. Separate `feature finalize`

Finalization is a distinct authority-bearing CAS successor operation. It requires an exact
current feature, an accepted review/authority decision, and human or policy authority. It
must re-read current state, reject stale exact references, create an immutable successor, and
support idempotent replay/conflict handling. It must not combine review ingestion, execution,
evidence capture, deployment, or automatic readiness.

The existing feature lifecycle values are `draft`, `active`, `completed`, and `cancelled`.
The implementation must use an existing reviewed transition (initially `active`) and record
the authority/review provenance in a namespaced feature extension. It must not create a new
feature status or authority record without a separate vocabulary decision.

### 7. `feature context`

This is a bounded read-only projection. It should return exact product/feature/requirement/
design/test references, lifecycle state, relevant review and planning references, context
digest, bounds, omissions, redactions, freshness, and safe next actions. It should reuse
generic exact reads, relationship listing, and bounded context services. It must not persist a
context snapshot or infer approval, acceptance, execution readiness, or evidence.

### 8. `feature readiness`

This is a fail-closed readiness projection that reports missing, invalid, stale, or
unresolved prerequisites. It must identify exact refs and stable blockers but must be marked
non-authoritative and must not finalize, approve, accept, dispatch, or mutate the feature.

Existing `RequirementsReadyContract`, architecture/readiness services, and Workflow readiness
providers are precedents. B0051 must not create a second Workflow readiness authority.

### 9. `plan explain` and `reference resolve`

`plan explain` renders a trusted semantic plan's aliases, dependencies, references, predicted
effects, omissions, rollback boundary, and authority non-goals. It must not accept arbitrary
untrusted mutation plans for execution.

`reference resolve` verifies exact references and reports missing, type-mismatched, stale, or
ambiguous logical identities. It must never silently choose a best match or accept shorthand
labels for a durable mutation/review input.

### 10. `feature create-batch`

Batch creation was gated until `feature create` proved schema validation, deterministic plans,
dry-run non-mutation, atomic persistence, rollback, exact references, idempotent replay, and
conflict behavior. That C5 gate is now met. The implemented batch is one bounded all-or-nothing
semantic plan; a batch command-file array remains sequential and non-atomic across entries and
must not be misreported as one transaction.

## Scope

### In scope

- module-owned closed command schemas, normalizers, plan builders, services, and tests;
- generic core preview/error changes only where a domain-neutral capability is proven
  necessary;
- command registration through `modules/sdlc/index.mjs`;
- exact reference validation and type/current-version checks;
- deterministic operation aliases/order and semantic plan fingerprints;
- dry-run, idempotency replay/conflict, rollback, and exact-reference output;
- planning review `reviewOf` assertions;
- bounded context/readiness projections and safe omission reporting;
- focused module tests, CLI routing/introspection tests, and PostgreSQL-backed integration
  evidence where credentials are available.

### Explicit non-goals

- no automatic approval, acceptance, finalization, execution, deployment, or evidence
  authority for agents;
- no provider transcript, secret, credential, or raw sensitive context output;
- no arbitrary agent-supplied mutation-plan executor;
- no command-file transaction-boundary change; command-file arrays remain sequential;
- no module-private DDL, migration, table, or SQL access;
- no new aggregate, agent, session, context-snapshot, readiness, criterion, or invariant
  record unless a later reviewed vocabulary decision proves the current model insufficient;
- no repository clone/init, branch observation, snapshot capture, or application identity in
  repository bootstrap;
- no silent historical feature-to-product reclassification;
- no execution/evidence ingestion in feature creation, review, or finalization;
- no batch command implementation before single-feature proof; the C5 gate is now met and C11
  is implemented at the available evidence tier;
- no claim of PostgreSQL persistence or fresh CLI evidence without explicit disposable
  database credentials and a successful fresh-process run.

## Dependencies and authoritative references

- `/home/michael/src/personal/vector/.docs/long-term-planning/agentic_aggregate_commands.md`;
- `/home/michael/src/personal/vector/.docs/bugfixes/B0050/README.md` and all B0050 steps;
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/02/interfaces.md`;
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/04/commands.md`;
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/domain-model.md`;
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/todo.md`;
- `/home/michael/src/personal/vector/src/core/contracts/VdbCommandContext.ts`;
- `/home/michael/src/personal/vector/src/core/cli/commandAdapter.ts`;
- `/home/michael/src/personal/vector/src/core/cli/commandInputValidation.ts`;
- `/home/michael/src/personal/vector/src/core/mutations/MutationPlanService.ts`;
- `/home/michael/src/personal/vector/src/core/storage/RecordService.ts`;
- `/home/michael/src/personal/vector/src/core/storage/RelationshipService.ts`;
- `/home/michael/src/personal/vector/src/core/context/CurrentContextService.ts`;
- `/home/michael/src/personal/vector/modules/sdlc/src/AggregateCommandContract.mjs`;
- `/home/michael/src/personal/vector/modules/sdlc/src/FeatureAggregatePolicy.mjs`;
- `/home/michael/src/personal/vector/modules/sdlc/src/ReleaseDeploymentMutationPlanBuilder.mjs`;
- `/home/michael/src/personal/vector/modules/sdlc/src/ReviewCommands.mjs`;
- `/home/michael/src/personal/vector/modules/sdlc/src/RequirementFinalizationService.mjs`;
- `/home/michael/src/personal/vector/modules/sdlc/src/ArchitectureDecisionFinalizationService.mjs`;
- `/home/michael/src/personal/vector/modules/sdlc/src/RequirementsReadyContract.mjs`;
- `/home/michael/src/personal/vector/modules/sdlc/src/QualifiedRecordVersionRef.mjs`;
- repository/product/feature/requirement/review schemas and `contains`/`reviewOf` definitions.

## Numbered steps and commits

1. [B0051-01 — Record the implementation contract](steps/B0051-01-record-contract.md)
2. [B0051-02 — Implement aggregate validation substrate](steps/B0051-02-aggregate-validate.md)
3. [B0051-03 — Implement semantic aggregate planning](steps/B0051-03-aggregate-plan.md)
4. [B0051-04 — Implement repository bootstrap vertical slice](steps/B0051-04-repository-bootstrap.md)
5. [B0051-05 — Implement draft feature creation](steps/B0051-05-feature-create.md)
6. [B0051-06 — Extend review for planning scopes](steps/B0051-06-planning-feature-review.md)
7. [B0051-07 — Implement separate feature finalization](steps/B0051-07-feature-finalize.md)
8. [B0051-08 — Implement bounded feature context](steps/B0051-08-feature-context.md)
9. [B0051-09 — Implement non-authoritative feature readiness](steps/B0051-09-feature-readiness.md)
10. [B0051-10 — Implement plan explanation and reference resolution](steps/B0051-10-plan-explain-reference-resolve.md)
11. [B0051-11 — Implement feature batch creation after single-feature proof](steps/B0051-11-feature-create-batch.md)
12. [B0051-12 — Integrated validation and closure](steps/B0051-12-integrated-validation.md)

## Planned commit ledger

| Commit | Purpose and observable outcome | Affected components | Dependencies | Required validation | Intended subject | Status |
| --- | --- | --- | --- | --- | --- | --- |
| B0051-C1 | Record the ordered command contract and shared adapter/preview/error design before production edits. | B0051 docs; current-task dossier | B0050 complete | documentation review; diff check; commit `e5ac2f3` | `B0051-C1: Record agentic aggregate command implementation contract` | proven (`e5ac2f3`) |
| B0051-C2 | Add trusted aggregate validation, exact-reference verification seam, structured issue mapping, and no-write tests. | SDLC aggregate validation; generic exact-read seam only if required | C1 | focused unit/schema tests; zero-executor dry-run tests; typecheck; CLI schema/introspection review | `B0051-C2: Add aggregate validation substrate` | implemented-unproven (unit/schema/static proven; fresh CLI/PostgreSQL blocked by explicit database credentials) |
| B0051-C3 | Add semantic plan preview/fingerprint/dependency explanation without persistence or allocator mutation. | mutation-plan preview contract; SDLC plan dispatcher | C2 | deterministic golden fixtures; dry-run state tests; typecheck; diff check | `B0051-C3: Add deterministic aggregate plan previews` | implemented-unproven (focused plan/schema/static proven; fresh CLI/PostgreSQL blocked by explicit credentials) |
| B0051-C4 | Implement atomic repository-only or repository-plus-product bootstrap with symbolic repository payload refs. | repository bootstrap builder/command/tests | C2–C3 | focused tests; dry-run; replay/conflict; rollback; fresh PostgreSQL integration | `B0051-C4: Implement repository bootstrap aggregate` | implemented-unproven (focused unit/schema/static proven; fresh PostgreSQL/CLI blocked by explicit credentials) |
| B0051-C5 | Implement draft feature aggregate and `contains` relationships with nested requirement validation. | feature builder/command/tests; feature policy repair if needed | C2–C4 | schema/negative examples; plan fixtures; dry-run; replay/conflict; rollback; PostgreSQL integration | `B0051-C5: Implement draft feature aggregate creation` | implemented-unproven (focused unit/schema/static proven; fresh PostgreSQL/CLI blocked by explicit credentials) |
| B0051-C6 | Make review planning-capable and persist exact `reviewOf` assertions without lifecycle mutation. | review normalizer/plan/command/tests | C2–C5 | planning-only/code-snapshot tests; human-approval negative; exact assertion and rollback integration | `B0051-C6: Support planning-scoped feature review` | implemented-unproven (focused unit/schema/static proven; fresh PostgreSQL/CLI blocked by explicit credentials) |
| B0051-C7 | Add separate exact-current feature finalization with authority and CAS successor semantics. | feature finalization service/command/tests | C5–C6 | stale/CAS; authority negatives; replay/conflict; successor and rollback PostgreSQL integration | `B0051-C7: Add separately authorized feature finalization` | implemented-unproven (focused unit/static proven; fresh PostgreSQL/CLI blocked by explicit credentials) |
| B0051-C8 | Add bounded exact-reference feature context projection with omissions/redactions/digest. | context command/projection/tests | C5–C7 | bounded/no-write/omission/redaction tests; CLI introspection/JSON | `B0051-C8: Add bounded feature context projection` | implemented-unproven (focused unit/static proven; fresh CLI/PostgreSQL blocked by explicit credentials) |
| B0051-C9 | Add non-authoritative readiness projection with deterministic blockers and stale handling. | readiness command/evaluator/tests | C5–C8 | blocker matrix; authority-negative; stale/missing exact refs; CLI JSON tests | `B0051-C9: Add non-authoritative feature readiness` | implemented-unproven (focused unit/static proven; fresh CLI/PostgreSQL blocked by explicit credentials) |
| B0051-C10 | Add trusted plan explanation and exact reference resolution surfaces. | plan/reference commands/tests | C2–C9 | ambiguity/type/stale tests; plan-golden rendering; no-mutation CLI tests | `B0051-C10: Add plan explanation and exact reference resolution` | implemented-unproven (focused unit/static proven; fresh CLI/PostgreSQL blocked by explicit credentials) |
| B0051-C11 | Add bounded feature batch creation only after C5 proof and complete all required evidence. | batch builder/command/tests; B0051 dossier | C1–C10; C5 persistence proof | batch atomicity/replay/conflict/rollback; full focused suite; typecheck/build/lint; strict audits; PostgreSQL or explicit limitation | `B0051-C11: Implement feature batch after single-feature proof` | implemented-unproven (unit/schema/static proof passed; batch PostgreSQL/CLI evidence pending explicit credentials) |
| B0051-C12 | Record final evidence, limitations, status, and post-commit transition. | B0051 README; current-task dossier | C1–C11 | final diff/status; `git diff --check`; evidence review | `B0051-C12: Validate agentic aggregate command phase` | implemented-unproven (C2–C11 available-tier proof passed; higher-tier PostgreSQL/CLI evidence remains explicitly limited) |
| B0051-COR1 | Record the post-C1 evidence transition and preserve the actual C1 hash before implementation continues. | B0051 README/step; current-task dossier | C1 | post-commit hash/status inspection; `git diff --check`; commit `9e2c88b` | `B0051-COR1: Record B0051 design evidence transition` | proven (`9e2c88b`) |
| B0051-COR2 | Complete the C1 step-local evidence record that was omitted from COR1 staging. | B0051-01 step | COR1 | step inspection; `git diff --check`; clean-status review | `B0051-COR2: Complete B0051 design evidence step record` | planned |

The ten capability implementation steps are intentionally split from the initial design
contract and final evidence transition. No step may combine review with finalization, context
with readiness authority, or single-feature proof with batch implementation.

## Current status

B0051 implementation C2–C11 is complete at the available unit/schema/static tiers. C11 was
implemented only after the fresh C5 persistence gate passed. The batch command is one atomic
semantic mutation plan; command-file arrays remain sequential and non-atomic across entries.
Batch-specific PostgreSQL and fresh-process CLI evidence is not claimed from this resumed shell
because explicit disposable PostgreSQL credentials are unavailable. The earlier COR4/COR5
portability and review-schema findings were repaired and their fresh evidence is recorded above.

`IMPLEMENTATION_COMPLETED` at available tiers. C2–C11 are implemented; C12 remains an
evidence/status transition. Higher-tier batch persistence/CLI validation remains operator-owned
and must not be inferred from unit/static evidence.

## Final implementation evidence

- Commits delivered: C2 `a851505`, C3 `1a13dbb`, C4 `3327046`, C5 `0f6a7a5`, C6 `573c1fd`,
  C7 `20561e7`, C8 `645f9c1`, C9 `6c5a85d`, C10 `edcc430`, corrective `d9ce3ad`.
- Focused B0051 suite: the affected aggregate/module-manifest suite passed after C11 batch
  implementation; the batch-specific file passed 8 tests.
- Fresh disposable fixture: PostgreSQL started and `prepare:test-db` passed; command
  introspection passed; SDLC module audit was blocked at trusted installation by
  `MODULE_SOURCE_REJECTED` because copied `AggregateValidation.mjs` could not resolve bare
  `ajv`; container and data-directory teardown were verified absent.
- COR4/COR5 follow-up: trusted SDLC installation/reload, command introspection, all four SDLC
  module integration files, planning-review persistence, human approval rejection, CAS
  finalization, active-successor reads, and the earlier feature smoke all passed. The repaired
  exact four-field reference, transaction-visible assertion validation, conditional guards, and
  persisted policy version are now covered by focused tests and fresh smoke evidence.
- Final available-tier module suite after C11: 151 test files, 746 tests passed, one skipped; three PostgreSQL
  integration suites failed before execution because `VDB_DB_PASSWORD`/
  `VDB_POSTGRES_PASSWORD` were unavailable.
- `npm run audit:definitions -- --strict`: passed; catalog valid, 45 record definitions and
  52 relationship definitions compiled, no issues.
- `npm run typecheck -- --pretty false`: passed.
- `npm run build -- --pretty false`: passed.
- `node --check` for all aggregate/context/readiness/plan command `.mjs` files: passed.
- `git diff --check`: passed; post-commit worktree clean.
- Fresh command introspection was blocked before execution because the strict harness requires
  complete `--db-*` arguments and explicit credentials.
- C11 batch implementation evidence: the closed batch schema, deterministic child aliases,
  exact child refs, duplicate/cross-child rejection, dry-run, one-plan failure boundary,
  replay/conflict identity, and sequential command-file distinction all passed in
  `modules/sdlc/tests/unit/FeatureBatchAggregateCommands.test.ts`.
- The resumed shell had no `VDB_DB_PASSWORD` or `VDB_POSTGRES_PASSWORD`; therefore no
  batch-specific PostgreSQL persistence, rollback, replay/conflict, or fresh CLI JSON claim is
  made. The three module integration setup failures are the same credential limitation.