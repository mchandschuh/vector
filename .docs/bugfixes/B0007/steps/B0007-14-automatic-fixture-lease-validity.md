# B0007-14 — Preserve the P6 automatic fixture lease during observation

## Contract

Keep the P6 automatic fixture's legitimate isolated runner observation within the
active lease validity window without weakening generic Workflow lease or candidate
authority checks. B1/B2 candidate completion, N1 agent-claim rejection, and T1
teardown must pass in a fresh fixture.

## Affected resources

- `/home/michael/src/personal/vector/scripts/test/phase6_automatic_fixture_test.js`;
- `/home/michael/src/personal/vector/src/core/workflow/PostgresWorkflowCandidateRepository.ts`;
- fresh aggregate `/home/michael/src/personal/vector/audit.log`;
- B0007-13 aggregate closure evidence.

## Confirmed defect

The first fresh B0007-13 aggregate failed only
`audit.phase6-automatic-fixture` B1/B2 with:

```text
Candidate observation requires current runner lease.
```

The adjacent P6 ingestion bridge passed, and the candidate repository correctly
retained its current active lease query. The automatic fixture claimed a 60-second
lease before context, isolated Git runner, and observation work. The fixture-local
lease was extended to 300 seconds in commit `a108360`; no production lease authority
or candidate validation changed.

## Evidence

The post-change fresh aggregate passed:

- H1 exact policy/PostgreSQL/Git fixture preparation;
- B1 automatic candidate completion with exact provenance;
- B2 repair history and successor candidate completion;
- N1 agent claim rejection;
- T1 generated durable/filesystem teardown.

The same aggregate completed with 88 passed and 3 explicitly blocked provider/live
audits, zero failed audits, exit `1`, and verified container/data teardown.

## Dependencies and non-goals

B0007-03 reset isolation, B0007-04 lease harness, and B0007-05 readiness composition
were already proven. This step does not change `WorkflowLeaseService`, candidate
repository authority, lease-expiry validation, or provider/live-evidence policy.

## Proposed commit

`B0007-14: Keep automatic fixture lease valid during observation`

## Status

Implemented and proven. Implementation commit: `a108360`.