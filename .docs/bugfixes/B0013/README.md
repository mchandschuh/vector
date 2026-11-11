# B0013 — Recover blocked Phase 09 Milestone D gate and explicit live-audit selection
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Recover the blocked P9-54 Milestone D promotion path without weakening its evidence
contract. The repair must close the five non-exempt aggregate failures, provide a
distinct requirement-author mock/live audit-owner split, make
`npm run audit:log-all --allow-live-agents` select the live owner explicitly, and
rerun the complete provider-free and live promotion evidence before P9-55 can open.

This bug is an operational/audit-contract recovery item. It does not authorize new
AgentWork runtime scope, a promotion waiver, replacement of live evidence with mock
evidence, or implementation of P9-55.

## Observed defect

P9-54 was truthfully recorded as `STOP_BLOCKED` in the committed gate dossier:

- `/home/michael/src/personal/vector/.docs/current-task/todo.md`
- `/home/michael/src/personal/vector/.docs/current-task/notes.md`
- `/home/michael/src/personal/vector/.docs/current-task/review.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/todo.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/audit-matrix.md`

The fresh provider-free aggregate reported:

```text
146 total; 138 passed; 5 failed; 3 blocked; exit 1
```

The five non-exempt failures were:

```text
audit.phase9.p9-01-close-phase-09-policy-decisions
audit.phase9.p9-02-decision-adoption-audit-and-runtime-reuse-registry
audit.phase8-clarification-targets
audit.phase8-agent-tools
audit.phase9.p9-38-restricted-requirement-author-role-profile-declaration
```

The three blocked rows were the two permitted P8 real-agent prerequisites and the
dependent P8 final gate. They remain allowed to be `BLOCKED` for cadence purposes only;
they do not prove any Phase 09 live-agent criterion.

The explicit live attempt also failed at the runner-policy boundary:

```text
npm run audit:log-all --allow-live-agents
```

reported the option as unknown to npm and ran the same provider-free
`/home/michael/src/personal/vector/scripts/audit_log_all.sh` path. The runner currently
does not parse or select a live-owner manifest family, and the manifest has no distinct
requirement-author live owner corresponding to the P9-54 contract.

## Reproduction evidence

The independent safe reproductions performed during intake were:

```bash
node scripts/test/phase9_p9_01_close_phase_09_policy_decisions_test.js --strict
node scripts/test/phase9_p9_02_decision_adoption_runtime_reuse_test.js --strict
```

Both exited `1` on 2026-09-23. P9-01 failed its exact 18-decision and authority/version
assertions. P9-02 failed its exact adopted-decision coverage assertion. Their unaffected
repository-scope, authority-boundary, non-mutation, and evidence-tier assertions passed.

The P9-38, P8 clarification-target, and P8 agent-tools failures were observed in the
fresh aggregate and direct reruns recorded in the P9-54 dossier. The direct unsourced
reruns exposed a PostgreSQL password/configuration failure, but that is not yet a
proven product root cause. B0013-02 must reproduce each owner against a freshly sourced
`.env` and isolated disposable PostgreSQL fixture before deciding whether the repair is
fixture/configuration, audit contract, or runtime behavior.

Aggregate fixture cleanup was independently verified after the P9-54 runs: both the
unique Docker containers and their `/tmp` data directories were absent. This bug must
retain that teardown requirement for every corrective run.

## Root-cause characterization and ownership

The condition is compound; no single root cause is claimed before the scoped repairs:

| Boundary | Confirmed observation | Earliest owner | Classification |
| --- | --- | --- | --- |
| Static audit contract | P9-01 no longer accepts the current exact decision register and P9-02 no longer accepts its exact decision coverage. | P9-01/P9-02 audit-contract owners and Phase 09 decision ledgers | Confirmed audit-contract drift |
| PostgreSQL/operator owner family | P9-38, P8 clarification-targets, and P8 agent-tools fail in the aggregate; unsourced direct reruns exposed password/configuration failure. | The respective audit/fixture owners | Configuration or fixture boundary not yet fully classified |
| Aggregate transport/selection | `audit_log_all.sh` is provider-free and has no argument/mode selection; npm does not implement `--allow-live-agents` for this script. | Aggregate runner and manifest owner | Confirmed runner-policy defect |
| Live evidence ownership | P9-54 requires separate mock and live requirement-author owners, but no distinct live requirement-author manifest owner runs. | P9-54 live-owner/manifest owner | Confirmed missing audit-owner contract |
| Promotion state | P9-54 cannot promote while required aggregate/live evidence is absent. | P9-54 gate | Correct fail-closed behavior; not itself a runtime defect |

## Required outcome

All of the following must be proven before B0013 may close:

1. P9-01 and P9-02 strict audits pass against the current Phase 09 decision/adoption
   ledgers while preserving exact authority, version, boundary, and no-runtime-claim
   checks.
2. P9-38, P8 clarification-targets, and P8 agent-tools pass from a sourced,
   isolated, disposable PostgreSQL fixture with generated identities, safe diagnostics,
   complete teardown, and absence verification. Any remaining product or contract
   failure must be repaired at its earliest owner rather than hidden as setup noise.
3. The central manifest contains distinct requirement-author mock and live owners. The
   mock owner remains provider-free and cannot claim live evidence. The live owner is a
   separate script/entry and proves the bounded requirement-author authority negatives
   required by P9-54.
4. The aggregate runner accepts an explicit live-mode selection and rejects or reports
   unsupported mode combinations clearly. Default `audit:log-all` remains provider-free;
   only the explicitly authorized live mode may run live owners, and it must retain the
   mock owners in the same aggregate as required by P9-54.
5. Live-mode output records safe provider/model/profile/configuration/run provenance,
   never secrets, raw credentials, unrestricted prompts, or unbounded provider output.
   Live execution remains unable to finalize, approve, answer human questions, or
   dispatch work.
6. A fresh provider-free aggregate and a fresh explicitly live aggregate both complete
   with truthful statuses, preserved exit codes, and verified container/data teardown.
7. The P9-54 inventory/promotion owner is rerun after all invalidated evidence is fresh.
   Only then may its disposition change from `STOP_BLOCKED` and P9-55 open.

## Scope boundary

In scope:

- the P9-01/P9-02 decision-register and audit-contract alignment;
- the P9-38, P8 clarification-target, and P8 agent-tools owner/fixture/configuration
  boundary;
- the aggregate runner mode contract and central manifest registration;
- separate provider-free/mock and live requirement-author audit owners;
- focused regressions, fresh aggregate runs, teardown/absence checks, and P9-54
  revalidation;
- B0013 and current-task evidence.

Out of scope:

- changing AgentWork runtime authority, queue/readiness ownership, finalization,
  human-answer authority, or direct dispatch;
- weakening any P8 or P9 assertion to make the aggregate pass;
- treating the permitted P8 live blocks as PASS or as P9-54 live evidence;
- embedding credentials in source, manifests, logs, or bugfix documents;
- making the default aggregate contact a provider;
- opening or implementing P9-55;
- changing the P9-54 gate to waive failed evidence.

## Dependencies and safety constraints

- Preserve the P9-54 gate contract in
  `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/steps/P9-54-milestone-d-promotion-gate-trusted-requirement-agent-entry.md`.
- Preserve the mock/live split in
  `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/audit-matrix.md`.
- Use only the checked-in disposable PostgreSQL image and unique container, port, and
  `/tmp` data directory. Never mutate shared/operator databases.
- Source `.env` only inside the fixture process. Do not print or persist secret values.
- Do not call a provider unless the operator explicitly enables live mode and supplies
  the documented configuration. Missing or stale live configuration remains `BLOCKED`.
- Re-run every invalidated audit after the final relevant change. A focused pass cannot
  substitute for the required full aggregate or live evidence.

## Validation contract

Focused/static validation:

```bash
node scripts/test/phase9_p9_01_close_phase_09_policy_decisions_test.js --strict
node scripts/test/phase9_p9_02_decision_adoption_runtime_reuse_test.js --strict
npm run check:audit-manifest
npm run check:audit-matrix-coverage
```

Sourced disposable-fixture validation for B0013-02 must include:

```bash
set -a; source .env; set +a
npm run prepare:test-db
npm run audit:phase9-p9-38-restricted-requirement-author-role-profile-declaration -- --strict
npm run audit:phase8-clarification-targets -- --strict
npm run audit:phase8-agent-tools -- --strict
```

The exact runner-mode contract and focused live-owner test are defined by B0013-03.
Closing evidence must include both:

```bash
npm run audit:log-all --strict
npm run audit:log-all --allow-live-agents --strict
npm run audit:phase9-milestone-d-gate -- --strict
```

The second command is only valid after B0013-03 defines and registers the live mode;
until then, its current unknown-option behavior is reproduction evidence, not a pass.

## Numbered steps

1. [Repair P9-01/P9-02 decision-register audit drift](steps/B0013-01-repair-decision-audit-contracts.md).
2. [Repair and classify the sourced P9-38/P8 owner family](steps/B0013-02-repair-sourced-owner-family.md).
3. [Implement explicit mock/live requirement-author audit selection](steps/B0013-03-explicit-live-owner-selection.md).
4. [Rerun aggregates and revalidate Milestone D promotion](steps/B0013-04-fresh-aggregates-and-p954-revalidation.md).

## Current status

B0013 is `IMPLEMENTATION_COMPLETED`. C1/B0013-01 through C3/B0013-03 are committed and
proven at their required static/sourced PostgreSQL/selection tiers. C4 is committed and
proven at the fresh aggregate/classification/teardown tier. The live requirement-author
evidence is unavailable, so P9-54 remains `STOP_BLOCKED` and P9-55 remains unopened.
