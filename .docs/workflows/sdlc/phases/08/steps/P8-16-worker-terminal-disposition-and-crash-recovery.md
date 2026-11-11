# Step P8-16 — Automate worker terminal disposition and crash recovery

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-16`. Workflow mapping: §§21–24, 27–28, 35–37, 51–55, and 58–59.

Prerequisites: P8-06 wait lifecycle, P8-09 Worker Control Facade, P8-12 restricted session/heartbeat, and
P8-15 host-observed candidate/ingestion are proven. P8-16 is the sole owner of runner outcome classification,
token-fenced terminal/release/retry submission, and crash/expiry recovery. P8-17 owns review dispatch; P8-18+
prove the assembled real-agent path. Do not restore a Cline transcript or create parent/child agents.

## Required reading

1. [`../todo.md`](../todo.md) P8-16, dependency chain, recovery coverage entries, and audit invariants 4–6;
   P8-06, P8-09, P8-12, and P8-15 final contracts.
2. [`../../06/steps/P6-06-attempts-claims-and-leases.md`](../../06/steps/P6-06-attempts-claims-and-leases.md),
   [`../../06/steps/P6-09-automatic-phase2-ingestion-and-candidate-completion.md`](../../06/steps/P6-09-automatic-phase2-ingestion-and-candidate-completion.md),
   [`../../06/audit-matrix.md`](../../06/audit-matrix.md), and Phase 06 lease/ingestion strict audits.
3. `src/core/workflow/{contracts,WorkflowLeaseService,PostgresWorkflowAttemptRepository,PostgresWorkflowCandidateRepository}.ts`,
   P8-09 Worker Control Facade, P8-11 pull-loop manifest/session safe status, and P8-12 heartbeat adapter.
4. `modules/sdlc/src/{IsolatedRunner,RunnerIngestionCoordinator}.ts`, Phase 02 run/snapshot commands, and their
   tests. Read only as observation inputs; this row must not reimplement host evidence capture.
5. P8-06 wait/release/reaper semantics, P8-14 successor/fresh-session contract, and P8-17 review boundary.
6. Existing Phase 06 lease worker process and PostgreSQL/Git fixture/teardown conventions; process skill.

## Objective

Implement one bounded runner-host disposition state machine that consumes safe session facts plus P8-15
host-observed candidate/ingestion receipts and submits exactly one appropriate P8-09 lifecycle operation:
`complete`, `release`, `fail`, retry-eligible recovery, or `markExecutedNotRecorded`. It persists a separate
redacted session lifecycle record/receipt—start, finish, abort/failure disposition, correlation, manifest digest,
and recovery classification—without confusing session/model text with candidate, test, or Phase 02 evidence.

When a host crashes, loses heartbeat, encounters lease expiry, or cannot determine whether a Git/test/ingestion
external effect was recorded, it must never repeat that unknown external effect. It must atomically or idempotently
record the uncertainty, stop the old session, and leave only policy-authorized fresh successor/reclaim work for a
future P8-11/P8-12 session. A stale worker/session can never terminally mutate a re-leased attempt.

## Required state-machine contract

Define a closed runner disposition input and durable safe receipt containing attempt/lease/worker/session/manifest
correlations, idempotency source key/digest, outcome category, observed receipt references, bounded redacted error
classification, timestamps, and recovery action. Keep model transcript, provider credential, claim token, raw tool
arguments/results, and raw terminal output out of session state.

Classify only these policy-defined outcomes:

- **candidate complete:** P8-15 has all current token-fenced candidate/snapshot/run/result receipts and declared
  validation outcome; submit P8-09 completion exactly once. Completion means ready for P8-17 review creation, not
  acceptance, merge, or deployment.
- **recoverable no external effect:** session startup/tool/host failure before any Git/command/ingestion effect;
  release or fail/retry only under named budget/policy, preserving attempt/session history and requiring a new
  manifest/fresh Cline session.
- **observed repair required:** P8-15 has a valid failed/repaired candidate history; do not overwrite it or call
  completion prematurely. Apply bounded policy and preserve distinct candidate sequences.
- **unknown/executed-not-recorded:** any crash/timeout/lost response after an external Git/command/ingestion side
  effect but before an authoritative receipt outcome. Call `markExecutedNotRecorded` with source idempotency and
  durable recovery identity; retry only record reconciliation/inspection, never the uncertain external action.
- **terminal policy failure/cancellation/expiry:** stop tools/session, use the current valid capability only where
  still active, otherwise rely on reaper/recovery. Expiry cannot be repaired by a late heartbeat or stale completion.

Specify state transitions, idempotency conflict behavior, retry limits/backoff, cancellation precedence, lease/session
stop order, crash checkpoints, and restart scanning bounds. Generic core may receive a domain-neutral durable session
lifecycle/recovery capability only through a core-owned migration justified for all modules; modules own no DDL.

## Numbered delivery steps

1. **Design dispositions and recovery journal.** Reconcile current attempt/candidate states with P8 session and
   external-effect phases. Define exact crash boundaries before/after session start, tool call, Git commit, validation,
   Phase 02 submission, candidate recording, and terminal submission; recovery keys; allowed transitions; and what a
   fresh process may inspect/reconcile. Assign any unsupported ambiguity to `executed-not-recorded`, never success.
2. **Implement narrow runner state machine.** Compose P8-09 operations behind host-only DTOs. Persist safe session
   lifecycle facts separately from P8-15 observation receipts and invoke one fenced lifecycle operation per outcome.
   Ensure duplicate callbacks/restart scans replay the same disposition safely; prevent terminal action if lease,
   manifest, worker, session correlation, candidate sequence, or source key is stale/foreign/conflicting.
3. **Implement expiry/cancellation/recovery control.** Integrate heartbeat failure, explicit cancellation, reaper,
   session stop/abort/dispose, and bounded restart reconciliation. Stop accepting tools before releasing/failing;
   do not spawn a retry session inline. Let normal P8-08/P8-11 reconciliation/claim choose any later fresh session.
4. **Focused tests.** Cover success-to-complete, pre-effect release/retry policy, terminal fail, failed validation/
   repair history, duplicate disposition, stale/foreign token/session, cancellation, expired lease/reaper race,
   crash at every external-effect boundary, response-lost-after-ingestion, response-lost-after-candidate record,
   and restart idempotency. Assert unknown-effect paths do not rerun Git/test/ingestion and every rejected mutation
   has named read-after-rejection attempt/lease/session/candidate/receipt checks.
5. **Strict PostgreSQL/Git audit.** Register a dedicated P8-16 audit using generated namespace/repository/profile/
   worker/attempt/session fixtures and controlled crash injection. Prove safe terminal completion, release/failure,
   expiry, cancellation, unknown-effect marker and ingestion-only recovery, bounded fresh successor/reclaim path,
   stale-token/session denial, no duplicate Git action/candidate/receipt, and teardown/absence. A fake Cline session
   is sufficient; P8-18 owns live model proof.
6. **Validate and commit.** Run focused core/runner/SDLC tests, typecheck/lint, migration checks if generic storage
   changed, audit manifest/matrix checks, strict PostgreSQL/Git audit, and `git diff --check`; update dossier evidence
   and commit only P8-16 artifacts. **Proposed commit message:** `P8-16: Add runner recovery disposition`

## Implementation notes

- `WorkflowLeaseService` delegates `complete`, `fail`, `release`, `markExecutedNotRecorded`, and `reapExpired`;
  preserve its repository token fencing rather than adding runner-side state setters.
- `PostgresWorkflowCandidateRepository` already derives `candidate-complete`, `repair-required`, and
  `executed-not-recorded` from independently supplied receipts. Do not let session finish reason alter those facts.
- “Retry” is a policy result that requires fresh matching claim/manifest/session. It is not renewal of an expired
  lease, reuse of a Cline session, replacement of history, or re-execution of an unknown side effect.

## Explicit non-goals

Do not restore/checkpoint a transcript, continue a prior Cline session, introduce parent/child agents, create review
work, accept/reject a candidate, add broad scheduler/fleet supervision, repeat unknown Git/test/tool effects, or
expose recovery/session journals to agents as authority.

## Definition of done

`P8-16` is `proven` only when strict PostgreSQL/Git crash and expiry evidence proves one bounded host state machine
records safe separate session/disposition history, submits only token-fenced idempotent outcomes, never repeats an
unknown external effect, and permits only policy-authorized fresh work after recovery while stale sessions cannot
change durable state.
