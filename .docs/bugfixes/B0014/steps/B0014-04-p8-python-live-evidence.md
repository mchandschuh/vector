# B0014-04 — Produce independent P8 Python live evidence

## Scope

Make the P8-19 Python owner pass under the explicit aggregate live contract and produce
an independent Python-specific current-run redacted evidence receipt.

## Required live proof

The owner must freshly prove explicit live/durable opt-in, independent `p819_` identity,
Python clarification selection, `main.py` materialization, exact `python3 main.py`
output, independent candidate/receipt/review correlations, authority negatives, and
child/Git/PostgreSQL teardown.

P8-18 evidence cannot satisfy any P8-19 criterion. Missing Python runtime, provider
configuration, or bounded live success remains a truthful non-pass.

## Affected artifacts

- `scripts/test/phase8_real_agent_python_test.js`;
- `scripts/live_audit_evidence.js`;
- shared P8 fixture/evidence helpers only where identity remains independent;
- manifest entry and safe evidence-ledger integration;
- focused Python live-owner tests/documentation.

## Validation

```bash
P8_PHASE8_DURABLE_FIXTURE=1 \
npm run audit:phase8-real-agent-python -- --run-live --run-durable --strict
```

Use an authorized provider and a fresh disposable fixture. Verify Python-specific
receipt identity, no secret leakage, and complete teardown/absence.

Evidence tier: fresh independent live CLI audit with disposable-fixture teardown. The
Python owner independently checks that its child composition emitted a current Python
receipt with `p8-python-live` evidence kind; JavaScript evidence cannot satisfy that
check.

## C4 implementation status

The Python owner now validates the child-produced current-run receipt and requires the
distinct `p8-python-live` evidence kind with `providerBacked=true` in live mode. Python
preflight, JavaScript preflight, receipt-contract, runner-contract, manifest, syntax, and
diff checks pass. Authorized provider-backed execution remains unavailable, so fresh
Python live functional evidence is not claimed.

## Planned commit

`B0014-04: Record independent Python live audit evidence`

## Dependencies

B0014-01 and B0014-02; B0014-03's independent fixture/evidence conventions; authorized
provider/model/API configuration and Python runtime.