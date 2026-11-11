# Step P8-15 — Integrate host-observed isolated execution and Phase 02 ingestion

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-15`. Workflow mapping: §§21–24, 27–28, 53–55, and 58–59.

Prerequisites: P8-12 restricted Cline/heartbeat and P8-14 human answer/successor/requeue are proven, plus P6
isolated-runner, candidate, and ingestion bridge evidence. P8-15 consumes a fresh capability-matched implementor
attempt after P8-14/P8-08/P8-11/P8-12. It captures candidate/validation observations and records Phase 02
receipts; P8-16 alone owns terminal/retry/crash disposition and P8-17 alone owns review dispatch.

## Required reading

1. [`../todo.md`](../todo.md) P8-15, runner-ingestion/candidate/evidence coverage entries, dependency chain,
   required invariants, and P8-16/P8-17 boundaries; P8-11 through P8-14 final contracts.
2. [`../../06/README.md`](../../06/README.md), [`../../06/data-flows.md`](../../06/data-flows.md),
   [`../../06/contracts.md`](../../06/contracts.md), P6-08/P6-09/P6-10 prompts/audits, and
   [`../../07/README.md`](../../07/README.md) independent review/evidence boundaries.
3. `modules/sdlc/src/IsolatedRunner.ts`, `RunnerIngestionCoordinator.ts`, snapshot/run ingestion command
   factories, Git capture providers, and their unit tests.
4. `src/core/workflow/{contracts,WorkflowCandidateService,PostgresWorkflowCandidateRepository,WorkflowContextService}.ts`,
   P8-09 Worker Control Facade, P8-11 manifest, P8-12 session adapter, and P8-16 planned recovery boundary.
5. `automation/interactive_hello_world.js` only as a direct prototype comparison: it captures a candidate/output
   but does not use persistent Workflow/Phase 02/review chain; do not retrofit or cite it as proof.
6. Existing P6 ingestion bridge/automatic fixture scripts, P7 Hello World fixture, audit manifest, and process
   isolated PostgreSQL/Git fixture cleanup procedure.

## Objective

Connect one post-clarification, fresh implementor attempt to the existing runner-owned isolated workspace and
Phase 02 evidence bridge. The host creates the disposable exact-base worktree, starts the restricted P8-12
implementor session under its manifest/profile policy, independently captures candidate OID/diff/paths and declared
command observations, ingests Git snapshot/run/result facts through `RunnerIngestionCoordinator`, and records the
required token-fenced candidate receipt through P8-09.

The agent may edit only the assigned isolated workspace using tools allowed by the runner/profile, and may report
claims/progress. It never creates the candidate receipt, runs an authoritative validation, uploads Phase 02 facts,
commits on behalf of the host, reports a passing result as proof, or accesses Vector credentials. This row captures
one candidate/repair-history bridge only; it does not complete/fail/retry the attempt (P8-16) or dispatch review
(P8-17).

## Required execution and evidence contract

For one exact claimed implementor attempt, define host-controlled configuration and receipts for:

- exact repository/base OID/branch/worktree from the P8-11/P8-12 package/context; `IsolatedRunner` allowed command
  argv list, timeout, output cap, max command/repair budget, safe environment, cleanup policy, and candidate commit
  message/sequence policy;
- session-to-workspace policy: only profile-approved Cline file/shell tools may touch the worktree; no inherited
  Vector database/config credentials, host home, unbounded PATH, external network, or arbitrary repository;
- host-observed pre/post candidate OIDs, changed paths, command start/end/exit/timeout, bounded redacted output
  digest/locator, base/post snapshots, and safe agent-claim separation;
- idempotent `RunnerIngestionCoordinator` submission using active lease capability and source key, producing exact
  candidate/snapshot/run/result receipts, repair feedback when declared validation fails, and P8 candidate state;
  and
- external-effect ordering/recovery handoff: after any Git/command side effect with uncertain ingestion result,
  retain enough safe identity to let P8-16 mark/reconcile `executed-not-recorded` without repeating the side effect.

Require declared validation to run against the captured candidate while host owns the worktree. A zero exit or agent
text alone is not completion/acceptance; all required receipts and current lease/session provenance must be present.

## Numbered delivery steps

1. **Design implementation-attempt orchestration.** Define exact inputs from selected-language successor package,
   manifest/profile/context, repository/base snapshot, allowed commands, validation checkpoints, repair budget,
   candidate sequence, telemetry/retention, and external-effect boundaries. Reconcile Cline tool policy with
   `IsolatedRunner` gateway: Cline does not gain unrestricted process access merely because runner invokes it.
2. **Compose host runner adapters.** Implement an external runner-host path that obtains current active capability
   through P8-09, builds `IsolatedRunner` from profile/package policy, creates the P8-12 implementor session inside
   the supplied workspace, runs declared validation through gateway, captures candidate, then calls the existing
   `RunnerIngestionCoordinator` while worktree remains available. Bind every receipt to attempt/profile/manifest/
   context/candidate sequence/source idempotency.
3. **Preserve observation authority and recovery.** Validate runner capture before ingesting; reject missing
   candidate/worktree/base/command facts or agent-only claims. On process/Git/test/ingestion failure, preserve
   redacted safe diagnostics and hand a nonterminal outcome to P8-16; do not call `complete`/`fail` or silently
   rerun an unknown side effect. Clean worktree/telemetry even if capture/ingestion fails.
4. **Focused tests.** Use fake Cline and real temporary Git where required to prove exact-base worktree, restricted
   environment/argv, candidate capture before validation ingestion, output redaction/digest bounds, Phase 02 receipt
   sequence/idempotent replay, repair candidate history, agent claim rejection, stale lease/manifest rejection,
   missing capture rejection, teardown, and no terminal workflow transition. Include named read-after-rejection
   checks for candidate/snapshot/run/result and Workflow candidate state.
5. **Strict real-Git/PostgreSQL audit.** Register a Phase 08 implementation-ingestion audit using generated
   repository/namespace/profile/attempt fixtures. Prove selected-language successor → fresh implementor attempt →
   isolated candidate commit → host-observed declared validation → snapshot/run/result/candidate receipts and safe
   repair feedback, with no agent database environment/authoritative claim and no automatic review/complete. Exercise
   controlled capture/ingestion failure to prove `executed-not-recorded` handoff without repeated Git effect; prove
   teardown/absence. No live model is required in this audit; P8-18 supplies real-agent end-to-end proof.
6. **Validate and commit.** Run focused runner/SDLC/core tests, typecheck/lint, audit manifest/matrix coverage,
   strict PostgreSQL/Git audit, and `git diff --check`; update dossier evidence and commit only P8-15 artifacts.
   **Proposed commit message:** `P8-15: Ingest isolated runner observations`

## Implementation notes

- `IsolatedRunner` currently creates a detached disposable Git worktree, permits only allowed command names,
  constrains `PATH`/workspace `HOME`, stores redacted command digest facts, and asks the host to capture while the
  worktree remains available. Preserve these host ownership properties; extend deliberately for profile/manifest
  correlation rather than bypassing it.
- `RunnerIngestionCoordinator.submit()` already rejects `agentClaim` and requires candidate OID/worktree. It ingests
  commit/snapshot/run/result before token-fenced candidate record. Reuse this ordering and improve typed contracts
  only as necessary; do not move this SDLC bridge into generic core.
- The direct interactive prototype independently prints exact output after runner capture but removes all state.
  P8-15 must use durable Phase 02 receipts; it must not convert prototype console output into authority.

## Explicit non-goals

Do not mark attempt complete/failed/retry, recover a crashed live session beyond safe handoff, dispatch or execute
review, merge/push/deploy, allow concurrent repository writers, retain raw transcripts/secrets, or treat a passing
command/agent statement as acceptance evidence.

## Definition of done

`P8-15` is `proven` only when strict PostgreSQL/Git evidence proves a fresh selected-language implementor attempt
uses a host-controlled isolated workspace to produce independently captured candidate/validation facts and durable
Phase 02/candidate receipts with repair history and unknown-effect handoff, while agent claims, stale capability,
missing capture, and cleanup failure cannot become execution or acceptance authority.
