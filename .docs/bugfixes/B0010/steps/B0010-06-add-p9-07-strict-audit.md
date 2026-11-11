# B0010-06 — Add the dedicated strict P9-07 audit

## Status

Planned. This step owns the dedicated evidence script and its manifest/matrix/package registration; it does not promote P9-07 without a successful fresh run.

## Objective

Add a strict operator-facing audit for B0010’s P9-07 implementation using the supported public command surface, fresh generated fixtures, durable PostgreSQL inspection, rejection readback, and explicit teardown.

## Affected artifacts

- `/home/michael/src/personal/vector/scripts/test/phase9_p9_07_versioned_low_risk_defaults_as_assumptions_test.js`
- `/home/michael/src/personal/vector/scripts/test/audit-manifest.json`
- `/home/michael/src/personal/vector/package.json`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/audit-matrix.md`
- Focused fixture helpers only where existing audit conventions require them

## Required audit cases

The strict owner must prove:

- positive matching low-risk policy-default application;
- exact policy/version/digest attribution;
- visible assumption semantics distinct from verified human fact;
- policy-not-adopted and policy-version mismatch rejection;
- unclassified and ambiguous applicability rejection;
- material-risk rejection;
- stale-input rejection;
- unauthorized application rejection;
- replay and changed-content idempotency conflict;
- immutable review successor and stale-CAS rejection;
- expiry, policy-supersession, and input-supersession review behavior;
- exact applicability refs and input digest persistence;
- targeted dependent-work semantics;
- read-after-rejection non-mutation;
- durable PostgreSQL state;
- fixture teardown and final absence queries.

Register the owner with invariant/use-case IDs covering `P9_07_I1`, `P9_07_I2`, `P9_07_I3`, `P9_07_UC01`, `P9_07_UC11`, `P9_07_UC12_UC23`, `P9_07_UC40`, scope, and teardown. The matrix must remain `implemented-unproven` or equivalent until the fresh owner run passes.

## Dependencies and boundaries

- Proven B0010-05 public surface.
- Existing strict P9-05/P9-06 audit fixture, manifest, package, and teardown conventions.
- PostgreSQL availability and generated fixture identities.

Do not create a test-only command. Do not claim live-agent/provider evidence. Do not add module-private DDL. If PostgreSQL is unavailable, record the owner as blocked rather than substituting unit evidence.

## Validation

```bash
npm run audit:phase9-p9-07-assumptions -- --strict
npm run check:audit-manifest
npm run check:phase9-p9-07-matrix
node --check scripts/test/phase9_p9_07_versioned_low_risk_defaults_as_assumptions_test.js
git diff --check
```

The audit must preserve the real exit code, record negative readback and teardown evidence, and remove all generated fixtures before exit.

## Planned commit

```text
B0010-06: Add strict P9-07 assumptions audit
```

## Stop conditions

Stop if the owner cannot use the actual public surface, inspect durable PostgreSQL state, prove non-mutation after rejection, or verify fixture absence. Do not update P9-07 to proven from aggregate suite success alone.