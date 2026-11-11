# B0023 — Repair Phase 9 live planner reliability and status-ledger drift
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the non-promotion Phase 9 defects discovered while evaluating P9-76 through
P9-80:

1. make the P9-76 provider-backed test-planner owner diagnosable and reliably bounded
   at the Cline session boundary without weakening fail-closed timeout, lease, manifest,
   tool, authority, receipt, or teardown rules; and
2. reconcile the Phase 09 long-lived todo projection for P9-78 and P9-79 with their
   already-proven dedicated audit owners and matrix entries.

P9-80 final promotion is explicitly excluded and remains an independent, manually
handled evidence-only activity.

## STATUS basis and observed baseline

The repository is clean at intake. The relevant historical evidence is:

- P9-76 implementation and live-owner commits: `70d4466`, `08f482a`, and `421683d`.
- Explicit-live aggregate `audit-log-all-1790571381-1052322` reached the provider-backed
  P9-76 owner but ended with `WORKFLOW_CLINE_SESSION_TIMEOUT` before a valid proposal and
  current-run passed receipt were produced. Aggregate result: 175 total, 172 passed,
  1 failed, 2 blocked; teardown verified.
- `ClineAdapter` applies a fixed default `120000 ms` session budget to the complete
  `session.start()` promise. The P9-76 runtime invokes it with a `60000 ms` heartbeat
  interval and inherits that default session budget.
- The adapter records a safe internal failure receipt and performs cleanup, but the
  P9-76 owner currently emits only bounded failure text and does not persist a
  promotion-safe blocked receipt containing the diagnostic classification.
- P9-78 owner `c081fb3` passed its declared invariants/use cases and teardown. P9-79
  owner `3b4954c` passed its declared invariants/use cases and teardown. The audit matrix
  records both rows as implemented, while
  `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/todo.md` still says
  both rows are planned and retains stale owner IDs.

The timeout's ultimate provider/SDK cause is not yet proven. B0023 must distinguish
provider latency, model/tool-loop behavior, SDK transport non-settlement, runner budget,
and owner-harness behavior before selecting a repair.

## Root-cause classification

| Defect | Boundary | Confirmed cause | Remaining diagnostic question |
| --- | --- | --- | --- |
| P9-76 live owner times out without a valid receipt | provider / SDK / runner / owner evidence handoff | The bounded Cline session rejects after its fixed session budget; the owner has no structured timeout handoff for the adapter's safe failure receipt. | Which phase consumed the budget: provider transport, model/tool interaction, host validation, or SDK non-settlement? |
| P9-78 status remains planned in Phase 09 todo | documentation / ledger | The owner commit updated the manifest and matrix but did not update the Phase 09 todo projection. | None material; fresh owner evidence and matrix state are already present. |
| P9-79 status remains planned in Phase 09 todo | documentation / ledger | The owner commit updated the manifest and matrix but did not update the Phase 09 todo projection. | None material; fresh owner evidence and matrix state are already present. |

## Scope

- Reproduce and classify the P9-76 timeout with safe diagnostics.
- Introduce a validated, bounded session-execution policy seam so a live owner can
  explicitly choose a safe budget without embedding P9-specific behavior in the generic
  adapter.
- Preserve hard manifest/lease expiry, cleanup, tool authorization, schema validation,
  host authority, and passed-receipt requirements.
- Make failed live attempts diagnosable through bounded, redacted event/receipt data;
  a blocked receipt must never satisfy promotion.
- Add deterministic regression coverage for timeout classification, cleanup, redaction,
  policy bounds, and blocked-receipt fail-closed behavior.
- Reconcile P9-78/P9-79 Phase 09 todo rows and add a consistency check preventing a
  proven matrix owner from retaining a planned todo projection.
- Re-run focused provider-free evidence and the explicit-live aggregate after the final
  implementation change, recording any provider/session blocker honestly.

## Non-goals and boundaries

- Do not modify, rerun for promotion, or otherwise change the P9-80 final promotion gate
  logic or status.
- Do not promote Phase 9 or create a Phase 10 successor.
- Do not treat provider-free, fake, mock, diagnostic, or blocked receipts as live passed
  evidence.
- Do not add automatic provider retries in the first repair; retries could duplicate
  provider work and complicate receipt uniqueness.
- Do not weaken timeout, lease, manifest, profile, tool, schema, authority, receipt, or
  teardown protections merely to obtain a pass.
- Do not persist API keys, database credentials, raw prompts, raw provider responses,
  unrestricted tool payloads, or unrestricted transcripts in promotion-safe evidence.
- Do not add execution, acceptance, approval, dispatch, merge, push, deploy, or promotion
  authority.
- Do not change P9-78/P9-79 runtime behavior unless reproduction identifies a separate
  implementation defect; their current audit evidence indicates ledger drift only.

## SOLID design boundary

| Principle | B0023 design application |
| --- | --- |
| Single Responsibility | Keep session-budget validation, timeout classification, adapter execution, owner evidence handoff, and Phase 09 ledger consistency as separate concerns. |
| Open/Closed | Add an injected bounded session policy/diagnostic seam rather than adding P9-specific conditionals to generic Cline execution. |
| Liskov Substitution | Preserve the existing SDK session, fake-session, and `ClineAdapter` contracts; existing timeout and cleanup tests remain valid. |
| Interface Segregation | Expose only the small policy and safe-failure diagnostic data needed by the owner; do not expose the full SDK transcript/session surface. |
| Dependency Inversion | Inject clock/timer/policy/diagnostic dependencies so timeout and cleanup behavior are deterministic and independently testable. |

## Ownership and dependencies

- Long-lived defect owner: B0023.
- P9-76 runtime boundary: `/home/michael/src/personal/vector/src/runner/ClineAdapter.ts`.
- P9-76 live owner: `/home/michael/src/personal/vector/scripts/test/phase9_test_planner_live_test.js`.
- Live evidence helpers: `/home/michael/src/personal/vector/scripts/live_audit_evidence.js`
  and `/home/michael/src/personal/vector/scripts/live_audit_event_log.js`.
- P9-78/P9-79 ledger owners:
  `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/todo.md` and
  `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/audit-matrix.md`.
- P9-80 remains outside B0023 and owns its own explicit promotion decision.

## Numbered steps

1. [Reproduce and classify the P9-76 timeout](steps/B0023-01-reproduce-and-classify-live-timeout.md).
2. [Implement bounded session policy and safe diagnostic handoff](steps/B0023-02-bounded-session-policy-and-diagnostics.md).
3. [Reconcile P9-78/P9-79 Phase 09 ledger state](steps/B0023-03-reconcile-phase9-ledger-state.md).
4. [Validate the repairs and rerun non-promotion evidence](steps/B0023-04-validation-and-live-rerun.md).

## Validation contract

Static and unit validation:

```bash
npm test -- --run \
  tests/unit/runner/ClineAdapter.test.ts \
  tests/unit/runner/ClineAdapter.timeout.test.ts \
  tests/unit/runner/ClineAdapter.host-context.test.ts
npm run typecheck -- --pretty false
npm run check:audit-manifest
npm run check:audit-matrix-coverage
npm run check:module-catalog
git diff --check
```

Focused provider-free validation must use fresh disposable fixtures for P9-78 and P9-79.
Explicit live validation, when configuration is available, must use:

```bash
npm run audit:log-all --allow-live-agents --strict
```

The live aggregate must be classified by owner and evidence tier. A timeout, missing
receipt, blocked receipt, or any unrelated aggregate failure keeps P9-76 unproven and
does not permit any P9-80 promotion claim.

## Current status

B0023-C1 is complete and classified the live failure as a model/tool correction loop:
the provider transport returned successfully, the bounded-context tool completed, and
the model submitted invalid test-case proposals that the host rejected with
`SDLC_TEST_CASE_PROPOSAL_SHAPE_INVALID`. The session remained active until the fixed
session budget and produced no valid receipt. This confirms an owner-contract/feedback
and correction-budget defect in addition to the generic timeout symptom; provider
transport failure is not supported by the captured evidence.

B0023-C2 is implemented but live-unproven. The test-planner proposal result now admits
only the existing non-authoritative valid DTO or a schema-valid bounded rejection
feedback envelope. The P9-76 owner distinguishes invalid kinds, caps correction attempts,
and returns terminal non-retryable feedback instead of throwing expected validation
errors through the SDK. Unit/schema/adapter checks pass and repeated fresh live runs now
clean up safely, but the provider/model still failed to produce a valid proposal; no
passed live receipt was emitted. P9-76 therefore remains blocked and no promotion claim
is made.

B0023-C3 is implemented: Phase 09 todo rows for P9-78/P9-79 now agree with the proven
matrix/manifest owners, and `check:phase9-ledger-consistency` prevents this specific
status/owner drift from recurring.

B0023-C4 completion evidence:

- Focused module/runner suite: 4 files, 24 tests passed.
- `npm run typecheck -- --pretty false` passed.
- `npm run check:phase9-ledger-consistency`, `check:audit-manifest`,
  `check:audit-matrix-coverage`, `check:module-catalog`, syntax checks, and
  `git diff --check` passed.
- Fresh P9-78/P9-79 provider-free fixture `vector-b0023-p978-p979-1790702763-1837838`
  passed both strict owners with all declared invariants/use cases and teardown/absence;
  `container_absent=true data_absent=true`.
- Final P9-76 explicit-live rerun reached provider transport and multiple bounded model
  turns but ended `WORKFLOW_CLINE_SESSION_TIMEOUT` without B3/B4 valid proposal evidence;
  teardown verified and no passed receipt was emitted.

Implementation is complete, but P9-76 live completion evidence remains blocked. This
README does not claim Phase 09 promotion or P9-80 completion.