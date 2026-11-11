# Phase 06 Automatic-Execution Audit Matrix

**Status:** Complete — all implemented Phase 06 matrix rules have a registered strict audit
owner. P6-11 final-gate evidence re-ran the entire manifest successfully; Phase 07-only rows
remain intentionally outside this matrix's implemented Phase 06 evidence.

## Promotion rule

No later role-runner row below may be labeled `Implemented`, added to
`scripts/test/audit-manifest.json`, or cited as a Vector receipt/authorization
until the installed SDLC module advertises the exact Phase 06 command in help,
installs its required definitions as `phase-6-enabled`, and a registered strict
fresh-process audit produces the named evidence. The narrow P6-03
`workflow.phase6.target-registration` exception has no CLI command by design: its
registered strict operator audit invokes the public generic core façade directly,
uses real PostgreSQL, and explicitly reports that it proves no later role-runner
behavior. A unit, static, or direct `automation/orchestrator.js` audit cannot prove
the later datastore role-runner contracts. The direct pipeline is a local
implementation precursor only; it does not provide readiness, human authority,
queue, external-effect, or retry semantics.

## Deferred invariant ledger

| Rule ID | Owner | Timing | Severity | Required future outcome | Status / required future evidence |
| --- | --- | --- | --- | --- | --- |
| `workflow.phase6.target-registration` | `workflow` + `module:sdlc` | `register/audit` | `error` | A checked-in trusted provider resolves only an immutable exact record view; generic core persists exact target/repository identities without a domain branch. Original, successor, and split planned commits remain distinct registrations; a rejected provider result leaves no state; audit fixtures are removed and absent after teardown. | **Implemented — P6-03:** manifest owner `audit.phase6-workflow-target`; strict real-PostgreSQL audit steps `H1`, `B1`–`B6`, `N1`–`N2`, `T1`–`T2`; synthetic checked-in non-SDLC provider portability proof. It does not execute arbitrary installed-module audits. |
| `workflow.phase6.queue-projection` | `workflow` | `reconcile/audit` | `error` | Registered exact targets reconcile through their domain-owned readiness façade into immutable durable decisions. Only `auto-dispatch` outcomes enter the active queue; stale/not-ready outcomes remove queue entries; persisted `[priority, tieBreaker]` order is deterministic; one repository/branch scope has one active entry. | **Implemented — P6-05:** manifest owner `audit.phase6-workflow-projection`; strict real-PostgreSQL steps `H1`, `B1`–`B2`, `N1`, `T1` prove durable auto-dispatch projection, deterministic ordering, stale removal, occupied-scope exclusion, and final fixture absence. No claim, lease, attempt, runner, priority-inference, CLI, or Phase 02 ingestion is claimed. |
| `workflow.phase6.queue-lease` | `workflow` | `claim/audit` | `error` | Only an exact ready target receives one active durable lease; claim-token holders alone may renew/complete; expiry/reclaim preserves recovery identity. | **Implemented — P6-06:** manifest owner `audit.phase6-workflow-lease`; strict real-PostgreSQL `H1`, `B1`–`B3`, `N1`, `C1`–`C3`, `T1` prove atomic token-fenced claim/renew/complete, stale-token read-after-rejection, competing worker safety, independent-scope progress, release/idempotency/unknown-effect recovery, crash-expiry reclaim, and teardown. No handoff, runner execution, or Phase 02 ingestion is claimed. |
| `sdlc.phase6.readiness-context` | `module:sdlc` | `evaluate/audit` | `error` | Exact required planning/policy/snapshot inputs and declared attributed inference govern policy-selected dispatch eligibility. Changed cited input invalidates the provider result; hard blocks cannot be overridden. | **Implemented — P6-04:** manifest owner `audit.phase6-readiness`; strict provider-contract steps `H1`, `B1`–`B2`, `N1`–`N2` prove hard-gate precedence, policy auto-dispatch, attributed inference, absent-input unverifiability, and dirty/stale notification. No CLI, persistence, queue, lease, final handoff, conflict/budget/redaction, or fresh-process integration is claimed; P6-05/P6-07 own those extensions. |
| `workflow.phase6.context-handoff` | `workflow` + `module:sdlc` | `compile/audit` | `error` | A current leased exact target compiles its finalized package in canonical order to transient redacted output and an immutable safe bundle receipt with exact package/policy/input, compiler, watermark, inference, omission/redaction, and digest provenance. Stale identity and required budget overflow do not persist a bundle. | **Implemented — P6-07:** manifest owner `audit.phase6-context-handoff`; strict real-PostgreSQL `H1`, `B1`, `N1`–`N3`, `T1` prove deterministic redacted handoff, token-fenced rejection/readback, stale package conflict, required-budget block, and teardown. No model/semantic invocation, runner/worktree/tool/Git execution, candidate/result, or Phase 02 ingestion is claimed. |
| `workflow.phase6.isolated-runner` | `module:sdlc` | `execute/capture/audit` | `error` | One module-private host creates a disposable exact-base worktree, mediates only profile-allowed bounded argv commands to an implementor with no database environment, and independently captures append-only candidate OID/path and redacted command facts in safe JSONL. | **Implemented — P6-08:** manifest owner `audit.phase6-isolated-runner`; strict real-Git `H1`, `B1`, `N1`, `T1` prove candidate capture, worktree cleanup, redaction, and denied command. No model invocation, merge/push, fleet transport, Phase 02 ingestion/candidate completion, or automatic dispatch is claimed. |
| `workflow.phase6.external-observation` | `workflow` + `module:sdlc` | `execute/ingest/audit` | `error` | Isolated runner execution is non-transactional. Candidate commits and validation checkpoints are runner-captured and Phase 02-ingested; agent claims remain untrusted; `executed-not-recorded` retries only ingestion and repair creates a new candidate. | **Implemented — P6-09:** manifest owner `audit.phase6-ingestion-bridge`; strict real PostgreSQL/Git `H1`, `B1`–`B2`, `N1`–`N3`, `T1` prove durable candidate/snapshot/run/result receipts, source replay, self-claim rejection/readback, bounded redacted repair feedback, terminal unknown-effect state, budget rejection/readback, and teardown. No acceptance/review or Phase 07 revision is claimed. |
| `workflow.phase6.happy-path` | `workflow` + `module:sdlc` | `operator audit` | `error` | One policy-auto-dispatchable simple planned commit is queued, leased, implemented as an observed candidate commit, runner-validated, captured, ingested, and becomes candidate-complete with exact provenance. | **Implemented — P6-10:** manifest owner `audit.phase6-automatic-fixture`; strict fresh-process PostgreSQL/Git `H1`, `B1`–`B2`, `N1`, `T1` prove exact auto-dispatch/lease/context provenance, isolated candidate completion, bounded redacted repair history/new candidate, agent-claim non-progression, and teardown. No daemon, acceptance/review, merge/push, model, or Phase 07 work is claimed. |

## Required future operator fixture

The Phase 06 completion fixtures named in `todo.md` must exercise one
policy-auto-dispatchable simple planned commit, exact finalized-package/readiness/context
provenance, queue/lease claiming, isolated candidate-commit execution, actual declared
validation capture, Phase 02 ingestion, candidate completion,
`executed-not-recorded` recovery, and an agent self-claim that does not become evidence.
A separate bounded repair fixture must capture a failing checkpoint, permitted sanitized
feedback, and a new candidate commit without loss of the prior observation or repetition
of an unknown effect. For every rejected write it must include a named read-after-
rejection non-persistence check. Audit-created durable fixtures must have generated
identifiers, explicit teardown, and final absence proof. The broader question-priority,
critical-path, conflicting-rule, and batch scenarios move to Phase 07's fixture.

The future audit catalog must use stable `H*`, `B*`, `N*`, `C*`, and `T*`
operation IDs, print raw safe operation evidence plus assertion results, and
compute `PROVEN` only when every required evidence step for a rule passes.