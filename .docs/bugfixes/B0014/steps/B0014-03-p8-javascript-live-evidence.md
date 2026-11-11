# B0014-03 — Produce independent P8 JavaScript live evidence

## Scope

Make the P8-18 JavaScript owner pass under the explicit aggregate live contract and
produce an independent current-run redacted evidence receipt.

## Required live proof

The owner must freshly prove explicit live/durable configuration, bounded Cline SDK
sessions, exact profile/tool/authority boundaries, durable clarification and human-wait
composition, restricted implementation, host-observed `index.js` output, candidate/
terminal/review correlations, authority negatives, and complete fixture teardown.

It must use `automation/lib/sdk_loader.js` and the direct SDK path already required by
the P8-18 contract. It must not use fake provider output, the interactive prototype, or
provider-free evidence as a live substitute.

## Affected artifacts

- `scripts/test/phase8_real_agent_javascript_test.js`;
- `scripts/live_audit_evidence.js`;
- P8-18 fixture/evidence helpers;
- manifest entry and safe evidence-ledger integration;
- focused JavaScript live-owner tests/documentation.

## Validation

```bash
P8_PHASE8_DURABLE_FIXTURE=1 \
npm run audit:phase8-real-agent-javascript -- --run-live --run-durable --strict
```

The run must use an authorized provider and a fresh disposable PostgreSQL/Git fixture,
record a safe receipt, verify teardown/absence, and retain no credentials or unrestricted
provider output. Run the affected preflight/negative checks afterward.

Evidence tier: fresh live CLI audit with disposable-fixture teardown. The owner now writes
the receipt only after its complete durable reference proof and owner-owned repository /
telemetry cleanup; the aggregate container/data absence remains runner-owned. No
provider-free or fake-SDK check can satisfy this step.

## C3 implementation status

The JavaScript owner now integrates the current-run receipt helper and records a
provider-backed receipt only after the full durable C2–C6 proof succeeds. Focused Node
syntax, provider-free preflight, receipt-contract, runner-contract, manifest, and diff
checks pass. Authorized provider-backed execution remains unavailable, so fresh live
functional evidence is not claimed.

## Planned commit

`B0014-03: Record independent JavaScript live audit evidence`

## Dependencies

B0014-01 and B0014-02; authorized provider/model/API configuration; Docker and the
checked-in PostgreSQL image.