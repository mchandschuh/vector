# B0022 — Restore SDLC test-planner descriptor admission and audit compatibility

## STATUS: PROVEN — P9-76 PROMOTION REMAINS BLOCKED BY A NON-B0022 GATE

## Objective

Repair the audit regressions introduced when the P9-69 restricted test-planner profile and its two proposal-only tool descriptors were added. The repair must preserve fail-closed descriptor admission, restore trusted SDLC module startup, align stale P8 audit expectations with the additive P9-69 contract, and prove the affected focused owners plus both fresh P9-76 aggregates.

## Baseline defect

The fresh P9-76 explicit-live aggregate selected 169 audits and completed with 164 passed, 5 failed, and 0 blocked. The failed owners were:

- `audit.phase8-clarification-targets` — stale exact profile expectation;
- `audit.phase8-agent-tools` — stale exact descriptor expectation and admission failure;
- `audit.sdlc-module` — trusted SDLC module installation rejected;
- `audit.sdlc-evidence` — fresh SDLC startup rejected the trusted module;
- `audit.phase9.p9-46-tool-descriptor-prompt-fragment-and-manifest-compatibility` — checked-in descriptor admission rejected.

The primary observed rejection was:

```text
MODULE_SOURCE_REJECTED
AGENT_TOOL_FORBIDDEN_FIELD:sdlc.test-planner.propose@1:resultSchema.properties.executionEvidence
```

The P9-69 descriptor intentionally uses `executionEvidence: { const: false }` to declare that the proposal-only tool does not produce execution evidence. The generic validator currently rejects the key by name before inspecting the safe negative constraint. The P8 audits also still expect the pre-P9-69 six-profile/eight-descriptor set.

## Scope

- Reproduce and document the five focused audit failures and their shared boundary.
- Permit only the bounded, literal-negative `executionEvidence: false` result-schema declaration required by P9-69.
- Keep actual execution/evidence authority fields and unsafe variants rejected.
- Update stale P8 focused audit expectations for the additive test-planner profile/descriptors.
- Re-prove trusted SDLC module installation, SDLC evidence startup, P9-46 descriptor compatibility, P9-69, and both fresh P9-76 aggregates.

## Non-goals and boundaries

- No new execution, evidence, coverage, acceptance, compliance, dispatch, or promotion authority.
- No P7 eligibility, traceability, coverage, or handoff algorithm changes.
- No P9-77 work or dossier.
- No broad removal of forbidden schema-key validation.
- No module-private DDL or PostgreSQL migration.
- No live-provider implementation or substitution of live evidence with mock evidence.
- No repair of unrelated failures unless a fresh aggregate identifies a B0022-owned regression.

## Ownership and dependencies

- Long-lived defect owner: B0022.
- Earliest implementation owner: `/home/michael/src/personal/vector/src/core/modules/agentToolDefinitions.ts`.
- Additive descriptor/profile audit owners: `/home/michael/src/personal/vector/scripts/test/phase8_clarification_targets_test.js` and `/home/michael/src/personal/vector/scripts/test/phase8_agent_tool_definitions_test.js`.
- Downstream operator owners: `sdlc_module_test.js`, `sdlc_evidence_test.js`, and the P9-46 compatibility audit.
- Promotion dependency: P9-76 remains blocked until both fresh provider-free and explicit-live aggregates satisfy their required evidence.

## Status

B0022 is proven. C1 reproduced the static descriptor failure; C2 repaired bounded descriptor admission; C3 refreshed additive audit contracts; C4 repaired shared existing-provider admission; C6 removed a duplicate SDLC command registration; and C5 proved all five affected focused owners plus both fresh P9-76 aggregate runs. P9-76 promotion is not claimed: the provider-free aggregate remains blocked by the pre-existing Phase 08 live-evidence gate, while the explicit-live aggregate passed.

## Final evidence

- Fresh P8 clarification owner: pass; seven profiles including `sdlc.test-planner@1`; teardown/absence proven.
- Fresh P8 agent-tools owner: pass; ten descriptors including both test-planner descriptors; negative controls and teardown/absence proven.
- Fresh P9-69 owner: pass; restricted planner path, proposal-only execution-evidence contract, and teardown proven.
- Fresh SDLC module owner: pass; trusted installation/reload, command routing, negative controls, and teardown proven.
- Fresh SDLC evidence owner: pass; all declared evidence/authority invariants, Phase 2 operator ownership, and teardown/absence proven.
- Fresh provider-free P9-76 aggregate: 165 selected, 164 passed, 0 failed, 1 blocked, exit 1. Sole blocker: `audit.phase8-final-gate` requires independently recorded JavaScript and Python live evidence.
- Fresh explicit-live P9-76 aggregate: 169 selected, 169 passed, 0 failed, 0 blocked, exit 0. Distinct current-run live receipts and teardown/absence proven.

The remaining provider-free blocker is not B0022-owned. P9-77 remains unopened and no promotion claim is made.

## Steps

1. `B0022-01-reproduce-and-characterize.md` — reproduce the focused failures and confirm the shared descriptor/module boundary.
2. `B0022-02-repair-result-schema-admission.md` — implement the narrow safe-negative validator exception with regression coverage.
3. `B0022-03-refresh-additive-audit-contracts.md` — update stale P8 audit expectations while retaining all security/authority negatives.
4. `B0022-04-prove-module-and-evidence-regressions.md` — repair shared existing-provider admission, then prove focused owners, fresh SDLC operator teardown, and both P9-76 aggregates.

## Evidence policy

Provider-free and explicit-live evidence remain separate. Every database-backed check uses a fresh disposable fixture and records teardown/absence. Credentials, provider transcripts, and raw sensitive payloads must not enter this README, the steps, or the current-task dossier.