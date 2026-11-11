# Phase 09 Implementation Steps — Progressive Product Discovery and Design

This directory turns every row of [`../todo.md`](../todo.md) into a standalone implementation prompt. The ledger remains authoritative: a prompt may add implementation detail/evidence guidance but cannot broaden Phase 09 authority or claim runtime capability without its named evidence.

Before every step, refresh the current-task dossier under the repository's process skill, reread the ledger row and predecessor evidence, inspect the exact code/schema/audit surfaces being modified, and keep unrelated changes out of the commit. A step may be split into numbered commits (`P9-XX.1`, `P9-XX.2`, ...); the prompt's suggested breakdown is advisory, but each subcommit must preserve the row's single ownership boundary.

Every durable fixture uses generated IDs, a dedicated PostgreSQL namespace/database setup as applicable, explicit teardown, and a post-teardown absence check. Every rejected mutation has a named read-after-rejection assertion. Run `git diff --check` before each scoped commit.

## PostgreSQL audit procedure

Every database-backed audit in this directory must run against a newly started
disposable `vector-postgres:pg17-age-1.6.0-pgvector-0.8.2` Docker container. Use a
unique container name, host port, and `/tmp` data directory; source `.env` only for
the container's `VDB_POSTGRES_*` startup values; wait for `pg_isready`; and run:

```bash
npm run prepare:test-db -- \
  --db-host 127.0.0.1 --db-port "$PORT" \
  --db-name "$VDB_TEST_DATABASE" \
  --db-user "$VDB_POSTGRES_USER" \
  --db-password "$VDB_POSTGRES_PASSWORD" --no-db-ssl
```

Run the appropriate audit script with the same complete `--db-*` arguments, or use
`npm run audit:log-all --strict`, which owns the equivalent fixture lifecycle. Do not
select the application connection through `VDB_DB_*`, `VDB_POSTGRES_*`, `.vdbrc`, or
`.vdbrc.json`. Install cleanup traps before container startup and verify container and
data-directory absence after the audit. Never record passwords.

## Sequential agent handoff

Start with [`P9-01`](./P9-01-close-phase-09-policy-decisions.md). Every step embeds the complete execution envelope needed to run it under `.cline/skills/process/SKILL.md` Section 8, create a fresh canonical `.docs/current-task/{todo,notes,review}.md` dossier, form/execute numbered commits, evaluate aggregate-audit cadence, and deterministically either continue to the exact successor or stop blocked/deferred. See [`execution-protocol.md`](./execution-protocol.md) for the cross-step summary; individual step files remain authoritative.

The completed current-task dossier for a step is committed with that step and preserved in Git history before the successor replaces the canonical files. The agent must not ask for permission merely to move to an already-approved next P9 step, but it must stop for genuine authority/evidence/prerequisite blockers.

## Full-audit cadence and promotion

No more than 10 completed Phase 09 steps may occur since the most recent successful `npm run audit:log-all`. Any legitimate qualifying full-suite run resets the cadence count. P9-21 and P9-64 are planned cadence checkpoints and may be skipped only when a qualifying qualifying full audit already occurred within the prior 10 completed P9 steps.

User-authorized aggregate exception: for cadence and Phase 09 continuation, exactly `audit.phase8-real-agent-javascript` (P8-18), `audit.phase8-real-agent-python` (P8-19), and `audit.phase8-final-gate` may remain `BLOCKED`. They remain visibly blocked and do not provide live evidence; every other aggregate failure/blocker remains a stop condition.

Promotion gates P9-11, P9-24, P9-35, P9-54, P9-67, P9-76, and P9-80 **always** require a fresh qualifying full audit suite and are never waived by a recent aggregate run. D/E/F/G additionally require a separate successful `npm run audit:log-all --allow-live-agents`; mock and live work remain separate audit scripts/manifest owners.

## Execution order

| Order | Step | Milestone | Minimum dependency |
| --- | --- | --- | --- |
| 1 | [P9-01](./P9-01-close-phase-09-policy-decisions.md) | A — Decisions, runtime reconciliation, and deterministic product intake | predecessor phases |
| 2 | [P9-02](./P9-02-decision-adoption-audit-and-runtime-reuse-registry.md) | A — Decisions, runtime reconciliation, and deterministic product intake | P9-01 |
| 3 | [P9-03](./P9-03-product-intention-representation-reconciliation.md) | A — Decisions, runtime reconciliation, and deterministic product intake | P9-02 |
| 4 | [P9-04](./P9-04-product-boundary-representation-reconciliation.md) | A — Decisions, runtime reconciliation, and deterministic product intake | P9-03 |
| 5 | [P9-05](./P9-05-product-intake-canonicalization-and-source-idempotency.md) | A — Decisions, runtime reconciliation, and deterministic product intake | P9-04 |
| 6 | [P9-06](./P9-06-exact-product-boundary-lifecycle.md) | A — Decisions, runtime reconciliation, and deterministic product intake | P9-05 |
| 7 | [P9-07](./P9-07-versioned-low-risk-defaults-as-assumptions.md) | A — Decisions, runtime reconciliation, and deterministic product intake | P9-06 |
| 8 | [P9-08](./P9-08-baseline-relationship-endpoint-and-carry-policy-matrix.md) | A — Decisions, runtime reconciliation, and deterministic product intake | P9-07 |
| 9 | [P9-09](./P9-09-deterministic-intake-boundary-default-postgresql-proof.md) | A — Decisions, runtime reconciliation, and deterministic product intake | P9-08 |
| 10 | [P9-10](./P9-10-interaction-profile-record-and-lifecycle.md) | A — Decisions, runtime reconciliation, and deterministic product intake | P9-09 |
| 11 | [P9-11](./P9-11-milestone-a-promotion-gate-deterministic-product-intake-foundation.md) | A — Decisions, runtime reconciliation, and deterministic product intake | P9-01–P9-10 |
| 12 | [P9-12](./P9-12-acceptance-criterion-allocator-contract.md) | B — Criterion identity, requirements, planning issues, risk, and product-level readiness | P9-11 |
| 13 | [P9-13](./P9-13-cas-backed-allocator-state.md) | B — Criterion identity, requirements, planning issues, risk, and product-level readiness | P9-12 |
| 14 | [P9-14](./P9-14-atomic-criterion-allocation-plus-requirement-mutation.md) | B — Criterion identity, requirements, planning issues, risk, and product-level readiness | P9-13 |
| 15 | [P9-15](./P9-15-criterion-correspondence-and-successor-semantics.md) | B — Criterion identity, requirements, planning issues, risk, and product-level readiness | P9-14 |
| 16 | [P9-16](./P9-16-closed-requirement-proposal-dto.md) | B — Criterion identity, requirements, planning issues, risk, and product-level readiness | P9-15 |
| 17 | [P9-17](./P9-17-deterministic-requirement-finalization-update-service.md) | B — Criterion identity, requirements, planning issues, risk, and product-level readiness | P9-16 |
| 18 | [P9-18](./P9-18-planning-issue-representation-and-relationship-reconciliation.md) | B — Criterion identity, requirements, planning issues, risk, and product-level readiness | P9-17 |
| 19 | [P9-19](./P9-19-planning-issue-lifecycle.md) | B — Criterion identity, requirements, planning issues, risk, and product-level readiness | P9-18 |
| 20 | [P9-20](./P9-20-risk-domain-classification-contract.md) | B — Criterion identity, requirements, planning issues, risk, and product-level readiness | P9-19 |
| 21 | [P9-21](./P9-21-deterministic-risk-policy-evaluation.md) | B — Criterion identity, requirements, planning issues, risk, and product-level readiness | P9-20 |
| 22 | [P9-22](./P9-22-product-level-requirements-ready-evaluator.md) | B — Criterion identity, requirements, planning issues, risk, and product-level readiness | P9-21 |
| 23 | [P9-23](./P9-23-deterministic-repo-less-product-requirements-reference-fixture.md) | B — Criterion identity, requirements, planning issues, risk, and product-level readiness | P9-22 |
| 24 | [P9-24](./P9-24-milestone-b-promotion-gate-requirements-core.md) | B — Criterion identity, requirements, planning issues, risk, and product-level readiness | P9-12–P9-23 |
| 25 | [P9-25](./P9-25-p7-graph-answer-composition-adapter.md) | C — Graph-grounded ambiguity and clarification semantics | P9-24 |
| 26 | [P9-26](./P9-26-graph-context-sufficiency-conflict-classifier.md) | C — Graph-grounded ambiguity and clarification semantics | P9-25 |
| 27 | [P9-27](./P9-27-deterministic-ambiguity-disposition-policy.md) | C — Graph-grounded ambiguity and clarification semantics | P9-26 |
| 28 | [P9-28](./P9-28-semantic-question-equivalence-key.md) | C — Graph-grounded ambiguity and clarification semantics | P9-27 |
| 29 | [P9-29](./P9-29-question-ordering-batching-budget-and-duplicate-suppression.md) | C — Graph-grounded ambiguity and clarification semantics | P9-28 |
| 30 | [P9-30](./P9-30-structured-answer-application-mappings.md) | C — Graph-grounded ambiguity and clarification semantics | P9-29 |
| 31 | [P9-31](./P9-31-structured-human-answer-application.md) | C — Graph-grounded ambiguity and clarification semantics | P9-30 |
| 32 | [P9-32](./P9-32-free-text-answer-interpretation-as-proposal.md) | C — Graph-grounded ambiguity and clarification semantics | P9-31 |
| 33 | [P9-33](./P9-33-targeted-readiness-dirtying-after-accepted-answers.md) | C — Graph-grounded ambiguity and clarification semantics | P9-32 |
| 34 | [P9-34](./P9-34-ambiguity-clarification-adversarial-fixture-suite.md) | C — Graph-grounded ambiguity and clarification semantics | P9-33 |
| 35 | [P9-35](./P9-35-milestone-c-promotion-gate-graph-and-clarification-semantics.md) | C — Graph-grounded ambiguity and clarification semantics | P9-25–P9-34 |
| 36 | [P9-36](./P9-36-exact-repository-branch-binding.md) | D — Repository binding and trusted planning-agent entry | P9-35 |
| 37 | [P9-37](./P9-37-repository-bound-phase-09-planning-workflow-target-provider.md) | D — Repository binding and trusted planning-agent entry | P9-36 |
| 38 | [P9-38](./P9-38-restricted-requirement-author-role-profile-declaration.md) | D — Repository binding and trusted planning-agent entry | P9-37 |
| 39 | [P9-39](./P9-39-trusted-profile-bound-planning-tools.md) | D — Repository binding and trusted planning-agent entry | P9-38 |
| 40 | [P9-40](./P9-40-full-p8-trust-path-session-composition.md) | D — Repository binding and trusted planning-agent entry | P9-39 |
| 41 | [P9-41](./P9-41-fake-provider-requirement-proposal-through-full-workflow-boundary.md) | D — Repository binding and trusted planning-agent entry | P9-40 |
| 42 | [P9-42](./P9-42-requirement-agent-authority-negative-controls.md) | D — Repository binding and trusted planning-agent entry | P9-41 |
| 43 | [P9-43](./P9-43-repository-bound-progressive-requirement-discovery-loop.md) | D — Repository binding and trusted planning-agent entry | P9-42 |
| 44 | [P9-44](./P9-44-phase-09-agentworkdefinition-amendment-and-atomic-schedule-migration.md) | D — AgentWorkDefinition first slice | P9-43 |
| 45 | [P9-45](./P9-45-bundled-definition-contribution-provider-adapters-and-module-admission.md) | D — AgentWorkDefinition first slice | P9-44 |
| 46 | [P9-46](./P9-46-tool-descriptor-prompt-fragment-and-manifest-compatibility.md) | D — AgentWorkDefinition first slice | P9-45 |
| 47 | [P9-47](./P9-47-generic-graph-change-journal-persistence-emission-and-bounded-reader.md) | D — AgentWorkDefinition first slice | P9-46 |
| 48 | [P9-48](./P9-48-definition-activation-cursor-disable-and-replay-head-bootstrap.md) | D — AgentWorkDefinition first slice | P9-47 |
| 49 | [P9-49](./P9-49-journal-target-discovery-exact-workflow-bridge-and-atomic-readiness-commit.md) | D — AgentWorkDefinition first slice | P9-48 |
| 50 | [P9-50](./P9-50-bounded-context-adapter-and-async-prompt-factory-planner.md) | D — AgentWorkDefinition first slice | P9-49 |
| 51 | [P9-51](./P9-51-sdk-final-content-capture-and-normalized-structured-final-output-transport.md) | D — AgentWorkDefinition first slice | P9-50 |
| 52 | [P9-52](./P9-52-trusted-validator-materializer-generic-question-route-and-graph-feedback.md) | D — AgentWorkDefinition first slice | P9-51 |
| 53 | [P9-53](./P9-53-requirement-author-single-file-migration-and-compatibility-proof.md) | D — AgentWorkDefinition first slice | P9-52 |
| 54 | [P9-54](./P9-54-milestone-d-promotion-gate-trusted-requirement-agent-entry.md) | D — Repository binding and trusted planning-agent entry | P9-36–P9-53 |
| 55 | [P9-55](./P9-55-architecture-driver-scenario-structure.md) | E — Architecture decisions and product/system design | P9-54 |
| 56 | [P9-56](./P9-56-restricted-architecture-proposal-role-profile-tools.md) | E — Architecture decisions and product/system design | P9-55 |
| 57 | [P9-57](./P9-57-architecture-decision-proposal.md) | E — Architecture decisions and product/system design | P9-56 |
| 58 | [P9-58](./P9-58-architecture-selection-finalization-service.md) | E — Architecture decisions and product/system design | P9-57 |
| 59 | [P9-59](./P9-59-product-level-architecture-ready-evaluator.md) | E — Architecture decisions and product/system design | P9-58 |
| 60 | [P9-60](./P9-60-pre-commit-design-representation-design-spec-decision-schema.md) | E — Architecture decisions and product/system design | P9-59 |
| 61 | [P9-61](./P9-61-system-context-trust-boundary-and-data-flow-proposal.md) | E — Architecture decisions and product/system design | P9-60 |
| 62 | [P9-62](./P9-62-security-privacy-and-operability-obligation-derivation.md) | E — Architecture decisions and product/system design | P9-61 |
| 63 | [P9-63](./P9-63-nested-component-responsibility-dependency-allocation.md) | E — Architecture decisions and product/system design | P9-62 |
| 64 | [P9-64](./P9-64-detailed-interface-state-error-failure-observability-design.md) | E — Architecture decisions and product/system design | P9-63 |
| 65 | [P9-65](./P9-65-product-level-design-strategy-ready-evaluator.md) | E — Architecture decisions and product/system design | P9-64 |
| 66 | [P9-66](./P9-66-architecture-system-design-fixture-suite.md) | E — Architecture decisions and product/system design | P9-65 |
| 67 | [P9-67](./P9-67-milestone-e-promotion-gate-architecture-and-product-system-design.md) | E — Architecture decisions and product/system design | P9-55–P9-66 |
| 68 | [P9-68](./P9-68-initial-test-strategy-mapping-contract.md) | F — Test strategy and P7-compatible scoped-work handoff | P9-67 |
| 69 | [P9-69](./P9-69-bounded-test-case-test-step-proposal-finalization-and-restricted-test-planner-path.md) | F — Test strategy and P7-compatible scoped-work handoff | P9-68 |
| 70 | [P9-70](./P9-70-exact-p7-traceability-materialization-refresh.md) | F — Test strategy and P7-compatible scoped-work handoff | P9-69 |
| 71 | [P9-71](./P9-71-existing-p7-policy-aware-coverage-composition.md) | F — Test strategy and P7-compatible scoped-work handoff | P9-70 |
| 72 | [P9-72](./P9-72-product-level-test-strategy-linked-evaluator.md) | F — Test strategy and P7-compatible scoped-work handoff | P9-71 |
| 73 | [P9-73](./P9-73-repository-scoped-exact-work-item-materialization.md) | F — Test strategy and P7-compatible scoped-work handoff | P9-72 |
| 74 | [P9-74](./P9-74-existing-p7-eligible-scoped-work-composition.md) | F — Test strategy and P7-compatible scoped-work handoff | P9-73 |
| 75 | [P9-75](./P9-75-full-product-discovery-handoff-fixture.md) | F — Test strategy and P7-compatible scoped-work handoff | P9-74 |
| 76 | [P9-76](./P9-76-milestone-f-promotion-gate-test-strategy-and-p7-scoped-work-handoff.md) | F — Test strategy and P7-compatible scoped-work handoff | P9-68–P9-75 |
| 77 | [P9-77](./P9-77-existing-p7-focused-decomposer-composition.md) | G — Existing P7/P6/P8 downstream composition and phase closure | P9-76 |
| 78 | [P9-78](./P9-78-existing-commit-scoped-design-explorer-and-p6-readiness-composition.md) | G — Existing P7/P6/P8 downstream composition and phase closure | P9-77 |
| 79 | [P9-79](./P9-79-full-deterministic-fake-provider-path-through-p8-execution-boundary.md) | G — Existing P7/P6/P8 downstream composition and phase closure | P9-78 |
| 80 | [P9-80](./P9-80-milestone-g-phase-09-final-promotion-gate.md) | G — Existing P7/P6/P8 downstream composition and phase closure | P9-77–P9-79 |

## Milestone gates

P9-11, P9-24, P9-35, P9-54, P9-67, P9-76, and P9-80 are evidence/promotion work only. They review completeness/correctness, reconcile `audit-matrix.md` + central manifest ownership, run operator-facing CLI/public-surface evidence, and record truthful promotion status. They never fix runtime defects in place.

Milestones D/E/F/G require separate live-agent scripts. `npm run audit:log-all` remains provider-free; `npm run audit:log-all --allow-live-agents` additionally selects those distinct live owners.
