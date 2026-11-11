# B0028-02b — Accept canonical negative authority flags in live result proof

## Objective

Repair the P9-76 owner’s B3 proof so it accepts the schema-valid, non-authoritative
proposal receipt returned by the host while continuing to reject positive authority claims.

## Reproduction and root cause

The fresh repaired live run reached the provider, completed the session, and received a
valid host proposal result. The result intentionally contains:

```json
{
  "authoritative": false,
  "persisted": false,
  "finalized": false,
  "executionEvidence": false
}
```

The owner’s recursive `hasForbiddenAuthorityKey()` helper rejects any key matching
`finalized` or `evidence` without considering its value. B3 therefore fails on the
canonical negative safety fields even though the proposal is valid and non-authoritative.

## Required work

- Permit only `finalized: false` and `executionEvidence: false` in the bounded result
  authority scan.
- Continue rejecting those keys when their value is truthy and continue rejecting all
  other authority-bearing keys.
- Preserve the result schema, host validation, receipt, and teardown gates.

## Planned commit

`B0028-C2b: Accept canonical negative authority flags in P9-76 proof`

## Status

`proven` in `74d7cf9`. The owner assertion permits only explicit `false` values for
`finalized` and `executionEvidence`; focused proof tests passed and the final live run
reached the corrected assertion.
