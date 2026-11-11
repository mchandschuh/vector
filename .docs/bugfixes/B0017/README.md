# B0017 — Make Phase 08 live audits unconditional and preserve redacted event logs
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the Phase 08 live-agent audit path so the dedicated JavaScript and Python real-agent
owners always execute their declared live/durable composition when invoked, without requiring
operator-only `--run-live`, `--run-durable`, or `P8_PHASE8_DURABLE_FIXTURE=1` switches. Capture
the bounded, redacted SDK event stream as a current-run audit artifact and retain its descriptor
with the live evidence handoff so Phase 08 promotion can inspect what the agent actually did.

P9-54 remains an evidence-only gate. This bugfix repairs the Phase 08 audit/evidence boundary;
it must not weaken P9-54 promotion requirements or fabricate receipts.

## Observed defect — 2026-09-24

The fresh explicit aggregate was invoked with `npm run audit:log-all -- --allow-live-agents
--strict` and entered the P9 requirement-author owner. That owner again reached host proposal
rejection and failed closed with `WORKFLOW_CLINE_SESSION_TIMEOUT`; the bounded aggregate was
terminated before Phase 08 owners ran. The prior explicit live run did reach Phase 08 live
owners, but Phase 08 final-gate N1/N2 reported:

```text
LIVE_AUDIT_EVIDENCE_LEDGER_MISSING
P8_LIVE_JAVASCRIPT_RUN_ID/P8_LIVE_JAVASCRIPT not supplied
P8_LIVE_PYTHON_RUN_ID/P8_LIVE_PYTHON not supplied
```

The Phase 08 scripts currently infer live/durable behavior from command-line flags and an
environment marker. The manifest and aggregate runner conditionally inject those values, which
allows a direct or aggregate invocation to run only preflight and prevents a durable live owner
from producing the independent evidence required by the final gate. The SDK trace is printed to
the aggregate log but is not persisted as a bounded, redacted event-log artifact associated with
the owner receipt.

## Required outcome

1. `phase8_real_agent_javascript_test.js` always runs its durable provider-backed composition
   when invoked as the real-agent audit owner; `--run-live`, `--run-durable`, and
   `P8_PHASE8_DURABLE_FIXTURE=1` are no longer prerequisites.
2. `phase8_real_agent_python_test.js` always runs its independent Python durable composition
   when invoked as the real-agent audit owner; its child invocation uses the same unconditional
   contract.
3. The aggregate manifest/runner no longer treats these owners as provider-free conditional
   rows. Live configuration remains sourced through the existing allowlisted shared provider
   resolver, and missing configuration fails closed without contacting a provider.
4. Each live owner persists a safe JSONL event log and metadata descriptor for the current run.
   Event payloads must be redacted/bounded, exclude API keys, prompts, raw transcripts, and
   unrestricted tool content, and include enough lifecycle/tool/transport information to aid
   AgentWorkDefinition configuration tuning.
5. The current-run live evidence handoff carries the event-log descriptor without weakening the
   receipt schema or allowing arbitrary receipt fields. Phase 08 final-gate validation must
   require the independent JavaScript and Python receipts and verify their event-log artifacts.
6. Disposable PostgreSQL, Git, session, event-log, and evidence fixtures are cleaned up after
   success, failure, timeout, and signal paths.

## Ownership and boundaries

| Concern | Owner | Scope |
| --- | --- | --- |
| Unconditional Phase 08 owner execution | B0017-01 | Phase 08 JavaScript/Python owners and manifest/runner metadata |
| Safe event-log capture and live evidence handoff | B0017-02 | SDK trace persistence, redaction, descriptor validation, receipts, final gate |
| Fresh aggregate and P9-54 revalidation | B0017-03 | Evidence-only reruns; no runtime repair in P9-54 |

Do not weaken ClineAdapter authority, host validation, session timeout, or receipt gating to
make an audit pass. Do not add credentials. Do not persist raw prompts, raw provider responses,
API keys, or unrestricted tool arguments. P9-55 remains unopened.

## Numbered steps

1. [Make Phase 08 live owners unconditional](steps/B0017-01-unconditional-live-owners.md).
2. [Capture redacted event logs and validate evidence handoff](steps/B0017-02-event-log-evidence-handoff.md).
3. [Rerun Phase 08 and P9-54 promotion gates](steps/B0017-03-phase8-p954-rerun.md).

## Validation contract

```bash
npm test -- --run tests/unit/scripts/live-audit-runner.test.ts tests/unit/scripts/aggregate-audit-classification.test.ts
npm run check:audit-manifest
npm run check:audit-matrix-coverage
npm run typecheck -- --pretty false
node --check scripts/test/phase8_real_agent_javascript_test.js
node --check scripts/test/phase8_real_agent_python_test.js
git diff --check
```

Authorized live validation must use fresh shared configuration and disposable fixtures:

```bash
set -a; source ./.env; set +a
npm run audit:phase8-real-agent-javascript -- --strict
npm run audit:phase8-real-agent-python -- --strict
npm run audit:log-all -- --strict
npm run audit:phase9-milestone-d-gate -- --strict
```

The final required evidence is current-run provider-backed JavaScript/Python receipts, valid
redacted event-log descriptors, verified teardown, and an independently successful P9-54 gate.

## Current status

The unconditional Phase 08 owner and event-log/evidence changes are implemented. Fresh
provider-backed JavaScript/Python owner evidence and the Phase 08 final gate passed. P9-54
remains blocked by the independent B0016 requirement-author aggregate timeout; B0017 does not
claim that unrelated P9 runtime defect is resolved.