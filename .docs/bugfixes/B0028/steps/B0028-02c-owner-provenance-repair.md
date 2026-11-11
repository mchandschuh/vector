# B0028-02c — Bind P9-76 proposal provenance to the admitted profile

## Root cause

The provider-backed run returned a schema-valid proposal with `provenance.profileId`
set to `security`, while the exact admitted profile is `sdlc.test-planner@1`. The
generic proposal schema/validator accepts any non-empty profile ID, and the owner’s B3
proof did not enforce the attempt-bound profile/declaration/context identity.

## Required work

- Validate proposal provenance against the exact admitted profile ID, declaration version,
  and compiled context digest.
- Return the existing bounded retryable `PROVENANCE_INVALID` feedback when identity drifts.
- Preserve acceptance of canonical negative authority flags and all existing host
  validation/receipt/teardown gates.

## Planned commit

`B0028-C2c: Bind P9-76 proposal provenance to admitted profile`

## Status

`proven` in `9e25f6f`. Focused regressions passed; the fifth live run exercised the guard
and correctly returned bounded retryable/terminal provenance feedback.
