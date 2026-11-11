# Step P8-02 — Persist bounded raw-command provenance and intake

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-02`. This is the SDLC bounded-intake foundation for persistent Hello World.

Prerequisite: `P8-01` is proven. P8-03 through P8-20 are not prerequisites and must not be partially implemented here.

## Required reading

1. [`../todo.md`](../todo.md) P8-02, related coverage entries, and dependency chain; [P8-01](./P8-01-decisions-and-closed-terms.md).
2. [`../../07/README.md`](../../07/README.md), [P7-01](../../07/steps/P7-01-eligible-scoped-work-and-readiness.md), and [P7-13](../../07/steps/P7-13-hello-world-automation-pipeline.md).
3. `modules/sdlc/index.mjs`, module catalog, record definition artifacts, `CoreCommands.mjs`, planning/clarification commands, and `SdlcEligibleScopedWork{Target,Readiness}Provider.mjs`.
4. `src/core/workflow/contracts.ts`, `WorkflowTargetService.ts`, `RecordServiceWorkflowTargetRecordReader.ts`, record/relationship facades, `scripts/test/phase7_hello_world_test.js`, audit manifest, and package scripts.

## Objective

Replace process-local Hello World command capture with a public durable bounded SDLC intake operation. It stores exact originating human command and produces an intake result that can become addressable scoped work only when the caller supplies established exact scope/readiness inputs. It never infers product boundary, architecture, criteria, tests, repository, policy, or authority from text.

The initial accepted kind is `hello-world`. This step does not register/queue a clarification-author target (P8-07/P8-08).

## Required contract and authority rules

Schema-validate a public input with exact command text/source, human actor, idempotency and correlation, exact repository/product/scope/policy/criterion/test-strategy references, branch, and constrained reference-path kind. Return persisted command reference, created/reused requirement/work item references, provenance links, intake digest, and status.

Reject before mutation or atomically roll back agent/service initial actor, blank/oversized/unsupported command, malformed identity/digest, missing/unresolvable/non-exact/cross-namespace inputs, scope/branch/owner mismatch, and any request to infer missing architecture/criteria/tests/authorization. Identical replay is `unchanged`; same source key with changed canonical input fails non-mutating.

## Numbered delivery steps

1. **Design records/provenance.** Reconcile `external-reference`, `requirement`, and `work-item` definitions. Prefer existing vocabulary only when exact/queryable provenance is retained; otherwise add cataloged module schema/relationship artifacts. Define canonical digest and deterministic identity without unordered `JSON.stringify` identity.
2. **Implement narrow façade.** Add module provider/service and command factory through generic record/relationship/workflow-target facades only. No SQL, transaction, or core SDLC branch. Fail closed when required schemas/policy/provider/exact records are unavailable.
3. **Construct bounded draft only.** Create/reuse requirement and U1-shaped scoped work-item draft with explicit unresolved language. Preserve supplied exact U1/U2 inputs and command text. Do not claim ready/queued/leased or invoke target registration.
4. **Focused tests.** Prove deterministic identity/replay/conflict, exact command retention, provenance traversal, supplied-input requirement, scope isolation, and no target/queue/attempt side effect. Every rejected mutation includes a named read-after-rejection assertion that no command/requirement/work item/relationship/idempotency state remains.
5. **Strict PostgreSQL audit.** Register `audit:phase8-...`; prove generated valid human intake/readback/replay, invalid/missing/stale/cross-scope rejection, no broad discovery from unrelated records, no queue/attempt creation, teardown and absence. Use the documented dedicated fixture.
6. **Validate and commit.** Run focused tests, definition/catalog/schema/typecheck as applicable, manifest/matrix checks, strict audit, and `git diff --check`; update dossier and commit only scoped artifacts. **Proposed commit message:** `P8-02: Persist bounded command intake`

## Implementation notes

- Preserve `sdlc.eligible-scoped-work`'s `RAW_INTENT_NOT_ELIGIBLE` behavior; never make arbitrary text dispatchable.
- `WorkflowTargetService.register()` requires exact record/provider identity. P8-07 owns registration of the clarification target.
- The direct `automation/interactive_hello_world.js` remains a separate temporary experiment; do not retrofit it or cite it as persistence evidence.

## Explicit non-goals

Do not implement general natural-language discovery, agent analysis/questions, profile/worker registry, target queueing/discovery, wait/resume, Cline launch, or Phase 02 execution/review integration.

## Definition of done

`P8-02` is `proven` only when strict PostgreSQL evidence proves human-attributed exact command persistence and safe replay of its supplied scoped draft/provenance, while under-specified intent fails closed with no Workflow dispatch side effect.
