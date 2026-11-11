# B0007-13 — Fresh aggregate rerun and implementation closure

## Contract

Run the complete strict aggregate through `npm run audit:log-all` after B0007-10
through B0007-14, record exact fresh fixture and teardown evidence, and classify every
non-passing outcome. Close implementation only when no independent failures remain and
all remaining provider/live outcomes are explicitly owner-blocked. Do not claim an
aggregate pass or Phase 08 promotion without the independently authorized live evidence.

## Fresh evidence

The fresh run recorded in `/home/michael/src/personal/vector/audit.log` used:

- image `vector-postgres:pg17-age-1.6.0-pgvector-0.8.2`;
- container `vector-audit-log-all-1790100625-1627336`;
- localhost port `33336`;
- data directory `/tmp/vector-audit-log-all-1790100625-1627336-data`;
- provider-free scope `provider_live_execution=disabled`;
- successful `prepare:test-db` and execution of all 91 manifest audits.

Final summary:

```text
Total: 91; passed: 88; failed: 0; blocked: 3; overall exit: 1.
audit_exit_code=1
teardown=verified container_absent=true data_absent=true
```

## Classification

| Audit | Result | Classification |
| --- | --- | --- |
| `audit.phase8-real-agent-javascript` | blocked | `PROVIDER_LIVE_OPT_IN_REQUIRED`: provider-free mode does not prove durable/live JavaScript composition. |
| `audit.phase8-final-gate` | blocked | `PROVIDER_LIVE_EVIDENCE_REQUIRED`: independent JavaScript/Python live evidence identifiers are absent; Phase 08 is not promoted. |
| `audit.phase8-real-agent-python` | blocked | `PROVIDER_LIVE_OPT_IN_REQUIRED`: explicit Python live/durable/provider settings are absent. |
| `audit.phase6-automatic-fixture` | passed | B0007-14 lease-duration repair proves H1/B1/B2/N1/T1. |

No independent audit failures remain. No provider request, live evidence identifier,
historical live run ID, or Phase 08 promotion was manufactured.

## Affected resources

- `/home/michael/src/personal/vector/audit.log`;
- `/home/michael/src/personal/vector/.docs/bugfixes/B0007/README.md`;
- B0007-10 through B0007-14 step/dossier evidence;
- `/home/michael/src/personal/vector/scripts/test_all.js` and manifest classification.

## Dependencies and non-goals

All previous B0007 steps are complete at their documented boundaries. The three
provider/live outcomes remain owner-blocked and require a separately authorized live
procedure; this step does not authorize or perform that procedure.

## Proposed commit

`B0007-13: Close B0007 aggregate evidence`

## Status

Implementation completed and evidence documented for the provider-free aggregate and
all independent defects. B0007 is `IMPLEMENTATION_COMPLETED`; it is not
`COMPLETED_EVIDENCE_DOCUMENTED` because three required live-provider outcomes remain
explicitly owner-blocked.