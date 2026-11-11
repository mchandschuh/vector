# Phase 09 — Progressive Product Discovery, Design, and Automated Planning Handoff

This directory is the implementation handoff package for Phase 09. It is modeled after Phase 08's decision register, ordered ledger, audit matrix, and standalone step prompts, but extends the documentation needed for the broader product-discovery/design domain.

## Authoritative implementation documents

- [`planning.md`](./planning.md) — phase scope, runtime-reuse laws, milestones, and ordered 80-step ledger.
- [`decisions.md`](./decisions.md) — closed Phase 09 policy register at `phase09-policy-decisions@1.0.0`; P9-01 records explicit approvals and deferrals before downstream implementation.
- [`decision-adoption.json`](./decision-adoption.json) — machine-readable closed policy-adoption registry.
- [`todo.md`](./todo.md) — authoritative ordered delivery ledger/status/evidence ownership.
- [`steps/README.md`](./steps/README.md) — standalone prompt index and execution discipline.
- [`steps/execution-protocol.md`](./steps/execution-protocol.md) — cross-step chaining, per-step dossier, audit-cadence, and stop/continue rules embedded in every prompt.
- [`audit-matrix.md`](./audit-matrix.md) — planned executable/static owner mapping and milestone promotion rules.
- [`agent_work_definition_detailed_design.md`](../../workflow/agent_work_definition_detailed_design.md) — adopted stable AgentWorkDefinition design; P9-44 records documentation/process adoption only.

## Supporting design contracts

- [`domain-model.md`](./domain-model.md) — representation/reuse and artifact responsibilities.
- [`ambiguity-and-question-policy.md`](./ambiguity-and-question-policy.md) — graph-before-ask, issue disposition, question equivalence/batching, and answer application.
- [`readiness-and-invalidation.md`](./readiness-and-invalidation.md) — product-level readiness, repository binding, exact freshness, and existing projection/carry-policy composition.
- [`decomposition-model.md`](./decomposition-model.md) — handoff from Phase 09 product planning to existing P7/P6/P8 decomposition/execution.
- [`use-case-catalog.md`](./use-case-catalog.md) — UC-01 through UC-56 review fixtures.
- [`test-plan.md`](./test-plan.md) — evidence tiers, operator-audit rules, mock/live separation, and promotion behavior.

## Handoff rule

Point the implementation agent at [`steps/P9-01-close-phase-09-policy-decisions.md`](./steps/P9-01-close-phase-09-policy-decisions.md). Every step is self-chaining: it loads the mandatory process/applicable repository skills, owns a fresh canonical `.docs/current-task/{todo,notes,review}.md` dossier, requires a Section-8 numbered commit plan, implements/validates/commits its narrow concern, applies the 10-step full-audit cadence, and either stops blocked/deferred or immediately opens the exact successor named by the step. See [`steps/execution-protocol.md`](./steps/execution-protocol.md).

The assigned Phase 09 task is to continue sequentially from the current step through
the terminal Phase 09 step P9-80 and record `PHASE09_COMPLETE`. Creating a dossier,
finishing an implementation commit, reaching a promotion gate, or completing an
ordinary step is not a stopping condition. The agent may stop before P9-80 only for
a genuine blocking condition or an explicitly approved deferral, with the owner,
impact, recovery attempts, and next action recorded in the current-task dossier.

**Completion evidence (2026-10-01):** provider-free aggregate
`audit-log-all-1790887649-388810` completed with 171 passed, 0 failed, and 2 expected
live-dependent blocks. Explicit-live aggregate `audit-log-all-1790888352-427300` passed all
178 owners, proved every P9-76/P9-80 invariant, emitted `PHASE09_COMPLETE P9_80`, and verified
container/data/evidence/artifact absence. Phase 09 is complete at the required evidence tier.

The completed dossier is preserved in each step's final Git commit before the next step replaces `.docs/current-task/*`. Promotion gates are evidence-only, always require a fresh successful full `npm run audit:log-all`, and cannot absorb missing implementation. Milestones D/E/F/G additionally require a separate successful `npm run audit:log-all --allow-live-agents` with distinct live audit owners.
