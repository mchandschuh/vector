# B0028 — Repair P9-76 live fixture target admission
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the P9-76 live test-planner owner so its seeded repository-bound planning target
can pass the generic Workflow readiness gate and reach the provider-backed Cline session.
Then rerun the live owner while monitoring the private conversation and bounded event log.

## Defect and root-cause classification

The fresh owner rerun passed explicit live configuration checks but stopped before provider
startup with `P9_TEST_PLANNER_TARGET_NOT_CLAIMED`. No conversation or provider event log
was created.

The owner seeds the referenced product record as logical type `feature`:

```js
context.records.create(record(refs.product, 'feature', ...))
```

The trusted `sdlc.repository-bound-planning` readiness provider requires the exact
product reference to resolve to a record whose logical type is `product`. It therefore
returns `PRODUCT_INPUT_INVALID`, reconciliation does not queue the target, and the
runner claim returns null. The failure is an owner-fixture contract defect, not a live
provider or Cline conversation failure.

The failed run also revealed that the wrapper cleanup could not remove the PostgreSQL
data directory as the host user because the container-owned files require privileged
cleanup. The disposable container was removed; the directory must be removed through a
root-owned cleanup path and verified absent.

## Scope

- Correct the P9-76 owner fixture product logical type to `product`.
- Add a provider-free regression/static assertion for the exact fixture vocabulary and
  readiness admission path where practical.
- Add bounded claim/readiness diagnostics so a future pre-provider claim failure records
  the safe outcome/reason code without exposing prompts or credentials.
- Rerun the live owner with a fresh isolated PostgreSQL fixture and private conversation
  artifact.
- Inspect the conversation/event log for model/tool/host behavior and classify the final
  outcome honestly.

## Explicit non-goals

- No weakening of readiness, target, lease, schema, authority, timeout, receipt, or teardown
  gates.
- No provider/model substitution, unbounded timeout, automatic live retry, or fake receipt.
- No changes to P9-80 or promotion policy.
- No persistence migration or module-private DDL.
- No durable raw prompt, transcript, credential, or unrestricted provider response.

## Numbered commit plan

1. [Record the owner-fixture defect and repair design](steps/B0028-01-record-and-design.md)
2. [Repair the fixture and add bounded admission diagnostics](steps/B0028-02-owner-fixture-repair.md)
   - [Repair the canonical negative-authority result assertion](steps/B0028-02b-live-result-assertion-repair.md)
   - [Bind live proposal provenance to the admitted planner profile](steps/B0028-02c-owner-provenance-repair.md)
   - [Forward the exact live task contract into Cline](steps/B0028-02d-forward-exact-live-task-contract.md)
   - [Make owner-bound provenance feedback explicit](steps/B0028-02e-explicit-provenance-feedback.md)
3. [Rerun and classify the live conversation](steps/B0028-03-live-rerun-and-classification.md)
4. [Validate and close B0028](steps/B0028-04-validation-and-closure.md)

| Commit | Purpose and observable outcome | Affected files/components | Required validation | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Record the exact pre-provider failure and root cause before source edits. | B0028 docs; current-task dossier | documentation review; diff check | `B0028-C1: Record P9-76 live fixture admission defect` |
| C2 | Seed the product with the canonical `product` logical type and preserve bounded claim diagnostics. | `scripts/test/phase9_test_planner_live_test.js`; focused owner/fixture test if needed | syntax; focused provider-free checks; typecheck; diff check | `B0028-C2: Repair P9-76 live fixture target admission` |
| C2a | Complete the canonical product payload after the next schema-admission reproduction (`kind: digital`). | `scripts/test/phase9_test_planner_live_test.js`; B0028 dossier | syntax; product schema inspection; focused tests; diff check | `B0028-C2a: Complete P9-76 product fixture schema` |
| C2b | Accept canonical explicit-false authority guards in the live B3 proof while rejecting positive claims. | `scripts/test/phase9_test_planner_live_test.js`; B0028 dossier | owner syntax; focused tests; fresh live rerun | `B0028-C2b: Accept canonical negative authority flags in P9-76 proof` |
| C2c | Reject schema-valid proposals whose profile/declaration/context provenance does not match the admitted live owner. | `scripts/test/phase9_test_planner_live_test.js`; provenance regression test | focused tests; typecheck; fresh live rerun | `B0028-C2c: Bind P9-76 proposal provenance to admitted profile` |
| C2d | Forward the owner’s exact proposal/provenance contract to the adapter instead of dropping the argument. | `scripts/test/phase9_test_planner_live_test.js`; task-forwarding regression | focused tests; typecheck; fresh live rerun | `B0028-C2d: Forward exact P9-76 live task contract` |
| C2e | State exact non-secret owner-bound provenance values in retryable correction feedback. | `scripts/test/phase9_test_planner_live_test.js`; feedback regression | focused tests; typecheck; fresh live rerun | `B0028-C2e: Make P9-76 provenance correction feedback explicit` |
| C3 | Run the fresh explicit live owner and inspect private conversation/event evidence. | B0028 evidence; no code unless a newly proven root cause requires it | live owner; teardown/absence; conversation classification | `B0028-C3: Rerun P9-76 live planner after fixture repair` |
| C4 | Record final validation, status, and provider/model/session limitations. | B0028 docs; current-task dossier | focused checks; manifest; typecheck; final review | `B0028-C4: Validate P9-76 live fixture repair` |

## Acceptance criteria

- The seeded exact product reference resolves as logical type `product`.
- Generic readiness returns `auto-dispatch` for the complete fixture and the owner reaches
  a claimed manifest before provider startup.
- The fresh run creates and closes the private conversation/event artifacts.
- The model/tool/host conversation is monitored using bounded safe events; raw sensitive
  content is not copied into durable evidence.
- A valid live proposal/receipt is claimed only if proposal validation and teardown pass.
- Any provider/model/session issue after the fixture repair remains explicitly classified.

## Status

The first B0027-era live rerun was blocked by the fixture logical-type mismatch. C2/C2a
repaired the logical type and canonical product payload. C2b repaired the negative-
authority proof, C2c bound proposal provenance, C2d forwarded the exact task contract,
and C2e made correction feedback explicit.

The application-owned fixture, authority-proof, provenance-binding, task-forwarding, and
feedback defects are repaired. Final live run `b0028-live-1790740972-2737106` proved the
provider/session path and exact task contract were active, but the provider model still
submitted provenance-invalid proposals three times. The owner failed closed, verified
teardown, and emitted no passed receipt. Remaining live completion is blocked by
provider/model non-convergence, not transport, timeout, or fixture admission.

## Completion evidence

- `d48a1d4` — B0028-C1 reproduction/root-cause dossier.
- `4601f17` — B0028-C2 logical-type fixture repair and admission diagnostics.
- `e55f542` — B0028-C2a canonical product `kind: digital` repair.
- `74d7cf9` — B0028-C2b canonical negative-authority proof repair.
- `9e25f6f` — B0028-C2c exact owner-bound provenance validation.
- `ad805cb` — B0028-C2d exact task-contract forwarding.
- `42cb3b4` — B0028-C2e explicit provenance correction feedback.

Final live run `b0028-live-1790740972-2737106`: H1/H2/H3/B1/B2/T1 passed; B3/B4
failed closed after three `PROVENANCE_INVALID` responses; session completed without
timeout; private conversation closed with 27 events, 50 redactions, and zero serialization
errors; bounded event log closed with 53 events and zero serialization errors; container and
data absence were verified; no passed receipt was emitted.
