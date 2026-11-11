# B0013-02 — Repair and classify the sourced P9-38/P8 owner family

## Scope

Reproduce and repair the shared boundary affecting:

- `audit.phase9.p9-38-restricted-requirement-author-role-profile-declaration`;
- `audit.phase8-clarification-targets`;
- `audit.phase8-agent-tools`.

Start from a freshly sourced `.env` and a unique disposable PostgreSQL fixture. Classify
each failure before editing: environment/configuration, fixture/harness, audit contract,
or product/runtime. A password/configuration error observed during an unsourced direct
rerun is a lead, not a root-cause claim.

Do not relax profile/tool authority, capability mismatch, human-only clarification,
provider portability, persistence, teardown, or absence assertions. Do not include
credentials or raw configuration values in logs or evidence.

## C2 design

The sourced reproduction proved a shared audit-contract drift rather than a PostgreSQL
configuration or runtime failure. The current SDLC module has five profiles and six tool
descriptors, including the bounded requirement-author profile/tools. C2 updates the three
stale owner contracts and the P8-10 synthetic fixture to represent those current
declarations exactly, while retaining all authority, schema, negative, portability, and
teardown assertions.

## Required outcome

Each of the three owners passes its strict required invariants from the supported,
sourced disposable-fixture procedure. If a genuine audit-contract or product defect is
found, repair it at its earliest owner and add the narrowest regression. If the failure
is configuration-only, repair the fixture/runner boundary and document the exact safe
configuration requirement. Every run must verify generated state, container absence,
and data-directory absence.

## Validation contract

```bash
set -a; source .env; set +a
npm run prepare:test-db
npm run audit:phase9-p9-38-restricted-requirement-author-role-profile-declaration -- --strict
npm run audit:phase8-clarification-targets -- --strict
npm run audit:phase8-agent-tools -- --strict
```

Also run the focused regression required by any code/fixture repair and record safe
fixture metadata, exit statuses, and teardown/absence checks. Do not treat a provider-
free or unsourced pass as live evidence.

## C2 evidence status

The sourced pre-change reproduction is recorded in the current-task notes. The audit
contract/fixture edits are proven at the sourced fresh-process PostgreSQL/operator tier
on 2026-09-24: all three strict owners passed with all invariants proven, focused unit
tests passed 18/18, syntax/diff checks passed, and teardown reported container/data
absence. The step does not prove provider/live-agent or aggregate promotion behavior.
Its scoped commit is the next C2 action.

## Planned commit

`B0013-02: Repair sourced P9-38 and P8 audit owner boundary`

## Dependencies

B0013-01 is independent and may be committed first. B0013-04 depends on this step’s
fresh strict owner evidence. This step does not implement live provider execution.
