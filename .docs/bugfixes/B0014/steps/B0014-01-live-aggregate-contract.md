# B0014-01 — Define the live aggregate execution and evidence contract

## Scope

Define a machine-checkable contract separating provider-free aggregate execution,
explicit live execution, and current-run live evidence. The contract must cover P8
JavaScript/Python evidence and the P9 requirement-author receipt without placing secrets
in source, manifests, logs, or bugfix documents.

## Required behavior

- Default mode excludes live-only owners and never sets live fixture flags or markers.
- Explicit `--allow-live-agents` selects live owners while retaining required mock owners.
- Live owner metadata declares its required arguments, environment markers, evidence kind,
  and teardown requirements.
- Evidence is current-run scoped, bounded, redacted, schema-validated, and rejects
  provider-free, stale, synthetic, or secret-bearing receipts.
- The contract preserves the existing `BLOCKED` classification when live prerequisites
  are absent; it does not convert unavailable execution into a pass.

## Affected artifacts

- B0014 README and current-task dossier;
- `scripts/test/audit-manifest.json` validation/schema;
- aggregate runner/evidence helper design;
- Phase 08/09 audit matrix and P9-54 documentation as required.

## Validation

```bash
node scripts/live_audit_evidence_test.js
node --check scripts/live_audit_evidence.js
node --check scripts/live_audit_evidence_test.js
git diff --check
```

Evidence tier: contract/unit/static review. The focused test passed on the current
implementation and proved positive receipt/ledger behavior, current-run binding,
duplicate-owner rejection, unsafe-field rejection, and absence of credential-shaped data
in the persisted ledger. This step cannot claim live provider proof.

## Planned commit

`B0014-01: Define live aggregate evidence contract`

## Dependencies

Research baseline only; implementation precedes B0014-02 through B0014-07.

## C1 evidence status

Implemented and proven at the contract/unit/static tier. The provider-neutral helper is
`/home/michael/src/personal/vector/scripts/live_audit_evidence.js`; its focused test is
`/home/michael/src/personal/vector/scripts/live_audit_evidence_test.js`. No provider was
contacted and no live functional evidence is claimed.