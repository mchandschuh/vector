# B0014 — Prove zero-block live aggregate audit execution
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the explicit live-agent aggregate path so that an authorized, fresh run of

```bash
npm run audit:log-all --allow-live-agents --strict
```

can truthfully produce a 100% `PASS` aggregate with zero failures and zero blocks,
while preserving the provider-free default aggregate and every Phase 08/09 authority,
teardown, evidence, and promotion boundary.

The target live result is:

```text
Total: 148; passed: 148; failed: 0; blocked: 0; overall exit: 0.
audit_exit_code=0
teardown=verified container_absent=true data_absent=true
```

The exact selected-owner count remains manifest-derived. If the manifest changes before
completion, the required outcome is 100% of the fresh explicitly selected live set with
`failed: 0`, `blocked: 0`, and exit `0`.

This bug produces evidence only from genuine bounded live-provider execution. It does
not authorize a waiver, simulated provider output, stale receipts, or P9-55.

## Observed defect

B0013 repaired explicit live-owner selection, but the fresh explicit-live aggregate still
reported:

```text
148 total; 144 passed; 0 failed; 4 blocked; exit 1
```

The blocked owners were:

```text
audit.phase9.requirement-author-live
audit.phase8-real-agent-javascript
audit.phase8-real-agent-python
audit.phase8-final-gate
```

The provider-free aggregate remained truthful and provider-free:

```text
147 total; 144 passed; 0 failed; 3 blocked; exit 1
```

Both aggregate fixtures were torn down and verified absent. The remaining live result is
not evidence of one isolated defect; research identified separate runner, evidence
handoff, P8 fixture, P8 final-gate, and P9 live-owner boundaries.

## Research and confirmed root-cause characterization

The following repository research was performed during intake:

- inspected `.cline/skills/bugfixes/SKILL.md` and `.cline/skills/process/SKILL.md`;
- read B0013 README/steps/current-task evidence and the P9-54 gate contract;
- inspected `scripts/test_all.js`, `scripts/audit_log_all.sh`,
  `scripts/test/audit-manifest.json`, `package.json`, and the focused runner test;
- inspected the P8-18/P8-19 live owners, P8 final gate, SDK loader, Cline client, and
  live fixture teardown paths;
- reviewed B0001/B0007 live-agent procedures and previous aggregate classification work;
- inspected Git history for the B0013 live-selection changes and P8 live fixture work.

| Boundary | Confirmed observation | Classification | Owning B0014 step |
| --- | --- | --- | --- |
| Aggregate live execution | `scripts/test_all.js` selects `aggregateMode: live` owners but forwards no owner-specific `--run-live`, `--run-durable`, or durable-marker configuration. | Confirmed runner orchestration defect | B0014-02 |
| P8 evidence handoff | `phase8_final_gate_test.js` requires current `P8_LIVE_JAVASCRIPT_*` and `P8_LIVE_PYTHON_*` evidence, but child audit processes do not produce or safely hand off those receipts. | Confirmed evidence transport defect | B0014-01, B0014-05 |
| P8 JavaScript owner | The durable owner has a genuine live path, but it can be reached only with explicit fixture flags/configuration and must emit current-run evidence. | Live execution/evidence integration gap | B0014-03 |
| P8 Python owner | The owner requires explicit live/durable flags and settings, then invokes an independent Python composition; aggregate live mode currently does not satisfy that contract. | Live execution/evidence integration gap | B0014-04 |
| P8 final gate | The gate checks process environment variables rather than a validated current aggregate receipt. | Confirmed stale/parent-process handoff risk | B0014-05 |
| P9 requirement-author owner | With configuration present, the current owner emits `P9_REQUIREMENT_AUTHOR_LIVE_SESSION_NOT_IMPLEMENTED`; it does not invoke Cline or produce a bounded session receipt. | Confirmed missing live functional owner | B0014-06 |
| Provider configuration | P8 uses the shared `P8_CLINE_*`/`CLINE_*` resolver, while P9 currently checks separate `P9_REQUIREMENT_AUTHOR_*` variables without SDK execution. | Configuration contract must be unified/documented | B0014-01, B0014-06 |
| Promotion | P9-54 correctly remains fail-closed until fresh live evidence exists. | Correct gate behavior; not a waiver target | B0014-07 |

## Required outcome

1. The default `npm run audit:log-all --strict` path remains provider-free, does not load
   live Cline execution, and retains truthful permitted P8 blocks when live evidence is
   unavailable.
2. Explicit live mode selects the required live owners and supplies only their declared
   live arguments/configuration. Mock owners remain distinct and provider-free.
3. P8-18 JavaScript and P8-19 Python each produce independent, current, bounded,
   redacted live evidence with verified disposable-fixture teardown.
4. The Phase 08 final gate consumes validated evidence from the current aggregate run,
   rejects stale/synthetic/provider-free receipts, and passes only when both language
   owners pass.
5. The P9 requirement-author live owner performs a genuine bounded Cline session,
   consumes pinned/redacted context, uses only its permitted tools, records a safe
   session receipt, and proves its authority negatives.
6. A fresh authorized explicit-live aggregate completes with no failures, no blocks, and
   exit `0`; every selected owner is `PASS`.
7. A fresh provider-free aggregate remains separate and truthful, and P9-54 is rerun
   only from fresh evidence. P9-55 remains unopened unless the existing gate contract
   independently promotes P9-54.

## Scope

- live aggregate argument/environment propagation and owner-specific manifest metadata;
- safe current-run live-evidence ledger/receipt contract;
- P8 JavaScript/Python live-owner integration and independent evidence output;
- Phase 08 final-gate current-run evidence validation;
- bounded P9 requirement-author live session and safe receipt;
- focused tests, manifest/matrix documentation, fresh aggregate runs, teardown checks,
  and P9-54 revalidation.

## Non-goals and boundaries

- Do not make the default aggregate contact a provider or expose live credentials to
  provider-free owners.
- Do not turn missing configuration, unavailable models, provider errors, or missing
  receipts into `PASS`; those remain `BLOCKED` or failed at their correct owner.
- Do not use fake SDK responses, the interactive Hello World prototype, stale evidence,
  or JavaScript evidence as Python evidence.
- Do not weaken P8/P9 assertions, tool scopes, session authority, finalization,
  approval, human-answer, dispatch, or promotion rules.
- Do not place credentials, API keys, database passwords, raw prompts, transcripts, or
  unrestricted provider output in source, manifests, logs, receipts, or bugfix docs.
- Do not change AgentWork runtime authority, introduce private module DDL, or open or
  implement P9-55.

## Dependencies and safety constraints

- B0013 commits `8168af9`, `e290765`, `6dafca6`, `b836b6a`, and `f3a6c42` are the
  predecessor evidence baseline. B0013 remains `IMPLEMENTATION_COMPLETED` with P9-54
  `STOP_BLOCKED` until this bug supplies the missing live evidence.
- Use only the checked-in disposable PostgreSQL image
  `vector-postgres:pg17-age-1.6.0-pgvector-0.8.2`, unique container/port/data paths,
  and temporary Git repositories. Never mutate shared/operator state.
- Source `.env` only inside the fixture process. Never print or persist secret values.
- Provider calls require explicit operator live authorization and documented provider,
  model, and API configuration. No live execution may be simulated if configuration is
  missing or stale.
- Every live fixture must use bounded timeout/cost/tool budgets, safe diagnostics, and
  `try/finally` cleanup with container, data-directory, Git, telemetry, and evidence
  absence verification where applicable.
- Any source, manifest, runner, or evidence-contract change invalidates affected prior
  aggregate evidence and requires fresh reruns.

## Validation contract

Focused/static validation must include:

```bash
npm run check:audit-manifest
npm run check:audit-matrix-coverage
node scripts/audit_runner_mode_test.js --strict
node --check scripts/test_all.js
bash -n scripts/audit_log_all.sh
git diff --check
```

Live functional validation requires an authorized operator environment and fresh
disposable fixtures. The final sequence is:

```bash
npm run audit:log-all --strict
npm run audit:log-all --allow-live-agents --strict
npm run audit:phase9-milestone-d-gate -- --strict
```

The live aggregate is complete only when its selected-owner summary is 100% `PASS`, with
`failed: 0`, `blocked: 0`, exit `0`, and verified teardown. A provider-free pass cannot
satisfy this criterion. Missing authorization/configuration remains a documented blocker.

## Numbered steps

1. [Define live aggregate execution and evidence contract](steps/B0014-01-live-aggregate-contract.md).
2. [Propagate explicit live execution through the aggregate runner](steps/B0014-02-live-aggregate-runner.md).
3. [Produce independent JavaScript live evidence](steps/B0014-03-p8-javascript-live-evidence.md).
4. [Produce independent Python live evidence](steps/B0014-04-p8-python-live-evidence.md).
5. [Validate current-run Phase 08 live evidence](steps/B0014-05-p8-final-gate-evidence.md).
6. [Prove the bounded live requirement-author session](steps/B0014-06-p9-requirement-author-live.md).
7. [Revalidate P9-54 and document the zero-block live aggregate](steps/B0014-07-zero-block-live-aggregate.md).

## Current status

B0014 is `IMPLEMENTATION_COMPLETED`. The contract, owner-specific runner propagation,
redacted current-run evidence ledger, P8 receipt/final-gate handoff, P9 fail-closed live
owner boundary, and wrapper teardown lifecycle are implemented and committed. Fresh
provider-free validation remains truthful at `144 passed / 3 blocked`; fresh explicit-live
validation is truthful at `144 passed / 0 failed / 4 blocked` because authorized provider
configuration and genuine bounded P8/P9 sessions were unavailable. P9-54 remains blocked
from promotion and P9-55 remains unopened.