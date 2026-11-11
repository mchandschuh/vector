# B0050 — Remove blockers to agentic aggregate SDLC commands
## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Remove the core and vocabulary blockers identified by the agentic aggregate command
review so repository bootstrap, feature aggregate creation, and planning review can be
implemented as closed, deterministic, idempotent, atomic commands.

## Observed blockers

1. `MutationPlanService` resolves aliases only in relationship/assertion endpoint fields.
   Record payloads cannot refer to records created by the same plan, preventing atomic
   repository/product bootstrap and nested forward/cyclic aggregates.
2. Aggregate commands do not yet have a shared stable result/error contract with JSON
   Pointer paths, retryability, and next actions.
3. The legacy feature schema contains an optional `productBoundary` structure even though
   B0025 establishes `product` as the product identity. New aggregate commands need an
   explicit policy that preserves legacy records without recreating feature-as-product.
4. Feature membership needs one unambiguous structural predicate. This task selects
   `contains`; ordinary feature creation will use `feature --contains--> requirement`.
5. `reviewOf` currently targets code-oriented scopes and does not cover planning review
   of feature/design-spec/planned-commit artifacts.

## Scope

### In scope

- core-owned preallocation and recursive symbolic payload-reference substitution;
- forward and cyclic symbolic references;
- unknown/malformed symbolic-reference rejection before writes;
- reusable SDLC aggregate result/error contract;
- feature aggregate policy and vocabulary documentation;
- planning-review scope relationship policy;
- focused unit/schema/static regression evidence.

### Explicit non-goals

- no implementation of `sdlc repository bootstrap`, `sdlc feature create`, or `sdlc feature review` command handlers in this bugfix;
- no automatic approval, readiness, execution, deployment, or Workflow authority;
- no command-file transaction change;
- no module-private DDL or migration;
- no first-class aggregate, agent, session, criterion, or invariant record;
- no silent conversion of historical feature records into product records;
- no broad planned-commit relationship expansion beyond review scope;
- no live-provider evidence claim.

## Dependencies and references

- `/home/michael/src/personal/vector/.docs/long-term-planning/agentic_aggregate_commands.md`;
- `/home/michael/src/personal/vector/.docs/bugfixes/B0008/README.md`;
- `/home/michael/src/personal/vector/.docs/bugfixes/B0025/README.md`;
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/02/interfaces.md`;
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/04/commands.md`;
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/domain-model.md`;
- `/home/michael/src/personal/vector/src/core/mutations/MutationPlanService.ts`;
- `/home/michael/src/personal/vector/modules/sdlc/vocabulary.md`.

## Numbered steps and commits

1. [B0050-01 — Record aggregate blocker contract](steps/B0050-01-record-contract.md)
2. [B0050-02 — Support symbolic payload references](steps/B0050-02-symbolic-payload-references.md)
3. [B0050-03 — Add aggregate result/error contract](steps/B0050-03-aggregate-contract.md)
4. [B0050-04 — Reconcile feature and planning review vocabulary](steps/B0050-04-vocabulary-reconciliation.md)
5. [B0050-05 — Integrated validation and closure](steps/B0050-05-integrated-validation.md)

## Planned commit ledger

| Commit | Outcome | Status |
| --- | --- | --- |
| `B0050-C1` | Analysis, bugfix README/steps, and current-task contract are preserved before implementation. | proven (`c4687d2`) |
| `B0050-C2` | Mutation plans preallocate create aliases and recursively resolve payload references, including forward/cyclic references. | proven (`83415eb`) |
| `B0050-C3` | SDLC aggregate result/error contract is reusable and tested. | proven (`15497f5`) |
| `B0050-C4` | Feature boundary policy, `contains` membership, and planning review scopes are explicit and validated. | proven (`67d3968`) |
| `B0050-C5` | Integrated required checks pass, or corrective work is separately recorded and committed. | proven (`c51c37d`) |
| `B0050-COR1` | Post-commit clean-worktree evidence and final status transition are recorded. | proven (final transition commit) |

## Status

C1–C5 are committed as `c4687d2`, `83415eb`, `15497f5`, `67d3968`, and `c51c37d`;
C5-COR1 records the final transition. All requested blocker criteria are proven at their
available unit, schema, static, and documentation tiers, and the post-commit worktree was
verified clean. PostgreSQL-backed integration evidence was not available because explicit
disposable database credentials were absent; no persistence integration claim is made.
Aggregate command handlers remain the explicitly documented next implementation phase,
not part of B0050.
