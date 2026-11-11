# B0029 — Repair P9-76 planner digest naming and bounded source material
## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Repair the P9-76 test-planner owner and bounded context contract so the agent receives
one unambiguous context digest and enough bounded semantic source material to derive
addressable test proposals from the selected requirement records.

## Defects

1. Generic workflow context uses `inputDigest`, while planner proposal provenance uses
   `contextDigest`. The live owner read `context.inputDigest` from a compile receipt whose
   digest is nested at `context.bundle.inputDigest`, causing the effective prompt and
   owner-bound feedback to contain `undefined`.
2. The repository-bound planner context resolved selected records but rendered only their
   exact references. The model therefore received IDs without requirement acceptance
   criteria or invariants.

## Scope

- Keep `inputDigest` as the generic workflow/bundle field.
- Use `contextDigest` as the canonical test-planner agent-facing provenance field and
  explicitly map it from the compiled bundle's `inputDigest`.
- Add a bounded, deterministic semantic source projection for selected requirements.
- Preserve exact source references, freshness, redaction, context-size bounds, proposal-only
  authority, receipt gating, and fail-closed behavior.
- Add focused regressions for digest mapping, prompt contents, source binding, and unsafe
  payload exclusion.

## Explicit non-goals

- Do not expose arbitrary raw record payloads, storage metadata, lease tokens, credentials,
  or unrestricted model context.
- Do not infer or discover design specifications/obligations unless exact refs are already
  selected by the bounded work-item context.
- Do not weaken proposal validation, provenance validation, authority checks, retry bounds,
  finalization, execution, evidence, or receipt safeguards.
- Do not issue a live receipt without a valid owner-bound proposal and teardown evidence.

## Numbered delivery plan

| Commit | Purpose | Affected files | Required evidence | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Record the naming/context-material defects and implementation contract. | B0029 docs; current-task dossier | documentation review; diff check | `B0029-C1: Record planner digest and context material defects` |
| C2 | Align the planner facade/owner digest mapping and expose bounded requirement source material. | planner descriptor, provider, agent-work prompt, live owner | focused module tests; syntax; typecheck; diff check | `B0029-C2: Align planner context digest and bounded source material` |
| C2a | Carry explicitly selected design-spec and obligation-source refs into the work item and expose bounded semantic projections without implicit traversal. | materialization command, target/provider validation, planner descriptor/provider, focused tests | materialization/provider/schema tests; syntax; typecheck; diff check | `B0029-C2a: Select explicit planner design and obligation sources` |
| C3 | Validate focused behavior and classify the fresh live owner without weakening receipt gates. | tests; B0029 evidence/dossier; live owner | focused tests; audits; fresh live owner; teardown/absence | `B0029-C3: Validate planner context contract repair` |

## Completion evidence

- C1: `9b47aeb` recorded the confirmed digest/property and semantic-context defects.
- C2: `b3d1cbb` aligned canonical `contextDigest` mapping and bounded requirement source
  projections.
- C2a: `bae300b` added explicit current design-spec/obligation source selection and bounded
  projections without implicit traversal.
- C3: fresh provider-backed owner `b0029-live-final-1790746236-2880127` passed H1/H2/H3,
  B1/B2/B3/B4, T1, and E1; proposal receipt was valid, proposal-only, and teardown passed.
- Current-run private conversation/event artifacts were redacted and removed after safe
  classification; no credentials, raw prompts, unrestricted responses, or invalid receipt
  remain in durable evidence.

## Research references

- `/home/michael/src/personal/vector/modules/sdlc/src/RepositoryBoundPlanningWorkflowContextProvider.mjs`
- `/home/michael/src/personal/vector/modules/sdlc/src/AgentToolDefinitions.mjs`
- `/home/michael/src/personal/vector/modules/sdlc/src/TestCaseProposalContract.mjs`
- `/home/michael/src/personal/vector/src/core/workflow/contracts.ts`
- `/home/michael/src/personal/vector/scripts/test/phase9_test_planner_live_test.js`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0028/README.md`