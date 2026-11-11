# B0024 — Provide discoverable agent facade documentation and descriptive failures
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the generic agent API facade so an agent has enough bounded information to
invoke an admitted operation correctly, recover from expected failures, or choose a
more suitable related operation. The facade must provide `help()` for the selected
operation surface and `help(command)` for one operation, and expected failures must
include descriptive command/parameter guidance even when the failure is not caused by
parameter validation.

The P9-76 test-planner correction loop is the first integration consumer. Its terminal
non-retryable feedback must remain authoritative so stale retryable feedback cannot
extend the session after terminal rejection.

## Defect and root-cause classification

The current agent boundary exposes operation IDs, a general description, and request
schemas, but does not provide a complete discoverable API contract. In particular:

- trusted descriptors do not require structured usage, selection guidance, or related
  operation hints;
- selected manifests do not preserve a complete documentation projection;
- the Cline facade has no generic `help()` or `help(command)` operation; and
- expected authorization, availability, stale-context, and other facade failures can
  be opaque to the model instead of carrying safe recovery guidance.

P9-76 also produces terminal feedback without owning it as immutable terminal state,
allowing stale retryable feedback to be returned later. This is an agent API contract
defect, not only a test-planner parameter-validation defect.

## Scope

- Add bounded descriptor documentation metadata and validate recursive parameter
  descriptions in request schemas.
- Preserve the documentation projection through the selected attempt manifest and
  descriptor digest.
- Add manifest-scoped facade `help()` and `help(command)` operations.
- Return bounded descriptive results for expected facade failures, including failures
  unrelated to parameters, while preserving fail-closed unexpected-error behavior.
- Make P9-76 terminal feedback immutable and authoritative with no validation or tool
  calls after terminal state.
- Preserve exactly-once cleanup, receipt, timeout, authorization, lease, and promotion
  rules.

## Explicit non-goals

- No arbitrary tool discovery, MCP server registration, CLI command re-export, or
  unselected-operation disclosure.
- No broad authority, storage, lease-token, credential, workspace, network, or raw
  transcript exposure.
- No weakening of schema, authorization, lease, timeout, cleanup, receipt, or
  promotion gates.
- No automatic live retries or fake provider-backed evidence.
- No changes to P9-80.
- No module-private PostgreSQL DDL or new persistence schema.

## Dependencies and ownership

- B0023 owns the prior P9-76 timeout/feedback repair and remains blocked on provider/model
  compatibility; B0024 consumes its terminal-feedback boundary without changing P9-80.
- Phase 08 descriptor and manifest contracts remain the long-lived generic owners:
  `.docs/workflows/sdlc/phases/08/steps/P8-10-trusted-declarative-domain-agent-tool-definitions.md`
  and `P8-12-restricted-cline-tools-and-heartbeats.md`.
- Phase 08's stable bounded error envelope remains normative:
  `.docs/workflows/sdlc/phases/08/decisions.md`.

## Numbered steps

1. [Record and design the category-level facade contract](steps/B0024-01-record-and-design.md)
2. [Add descriptor documentation and manifest projection](steps/B0024-02-descriptor-documentation-and-manifest.md)
3. [Add facade help and descriptive expected failures](steps/B0024-03-facade-help-and-failures.md)
4. [Persist terminal correction state in the proposal controller](steps/B0024-04-terminal-attempt-controller.md)
5. [Validate focused, audit, and live boundaries](steps/B0024-05-validation-and-live-classification.md)
6. [Make validation feedback self-contained and rerun P9-76](steps/B0024-06-self-contained-validation-feedback.md)

## Status

The defect was reproduced by code inspection and prior P9-76 evidence: the model received
insufficient operation guidance, expected failures were not uniformly descriptive, and
terminal feedback was not an authoritative owner state. C1–C6 implementation and
provider-free validation are complete. C6 now carries bounded all-error schema diagnostics
through the facade, renders actionable constraints in the primary message, and lists
allowed enum values directly in SDLC proposal feedback. The fresh provider-backed P9-76
owner run `b0024-c6-live-1790715945-2124679` reached provider transport, one bounded
context call, and two proposal calls before `WORKFLOW_CLINE_SESSION_TIMEOUT`; it emitted
no valid proposal or receipt and verified fixture teardown. This remains an external
provider/session blocker, not a reason to weaken the facade or receipt gate.

## Validation contract

```bash
npm test -- --run \
  tests/unit/modules/AgentToolDefinitions.test.ts \
  tests/unit/workflow/WorkflowAttemptManifestService.test.ts \
  tests/unit/runner/ClineAdapter.test.ts \
  tests/unit/runner/ClineAdapter.host-context.test.ts \
  modules/sdlc/tests/unit/TestPlannerProposalAttemptController.test.ts
npm run typecheck -- --pretty false
node --check scripts/test/phase9_test_planner_live_test.js
npm run check:audit-manifest
npm run check:audit-matrix-coverage
npm run check:module-catalog
npm run check:phase9-ledger-consistency
git diff --check
```

Fresh P9-76 remains provider-backed evidence. A model/provider incompatibility may
leave live completion blocked even when the generic contract and regressions are
proven. That result must not create a passed receipt or imply P9-80 promotion.

## Current implementation status

B0024-C1 through C6 are implemented. Descriptor/manifest and generic facade behavior are
proven at focused unit and strict provider-free audit tiers. The terminal controller and
P9-76 owner integration are implemented and regression-tested. C5 and C6 completed
focused, static, provider-free, and fresh provider-backed classification. The generic
repair is implementation-complete, but B0024 cannot use
`COMPLETED_EVIDENCE_DOCUMENTED` while the required provider-backed P9-76 pass/receipt
remains blocked.
