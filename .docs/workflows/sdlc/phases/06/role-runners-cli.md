# Phase 06 Runner and Role Boundaries

## Purpose

Phase 06 does not expose a broad catalogue of autonomous roles. It proves one
automatic, policy-bounded implementation path for one ready SDLC planned commit.
Workflow owns durable target/queue/attempt/lease control; the external runner owns the
isolated execution environment; the SDLC module owns domain policy and interpretation
through public Vector façades.

## Control protocol

The initial machine contract may be a dedicated CLI/library protocol because Vector is
currently a CLI/library, not an HTTP service. Its envelopes must be transport-neutral
so a later runner HTTP API can preserve the same claim/heartbeat/result semantics.

```text
claim-next → revalidate readiness/context → receive attempt + lease + context bundle
  → create isolated workspace → execute → capture observations
  → heartbeat while active → submit observed result → candidate completion
```

Every request includes runner identity, profile/version, correlation ID, canonical
source idempotency key, and exact target/context references. Claim returns an
attempt-scoped capability containing attempt/lease/claim-token/expiry/runner identity
and only permitted heartbeat, observed-checkpoint, candidate-completion, fail, and
release operations. A repeated request with the same identity and input digest returns
the existing receipt; a changed digest is a non-mutating conflict.

## Authority partition

| Participant | May do | May not do |
| --- | --- | --- |
| SDLC command/provider | Evaluate declared SDLC policy; submit declarative plans via public facades | Receive SQL, a PostgreSQL repository, transaction handle, or arbitrary checkout access |
| Workflow control plane | Form queue, lease a target, track attempt state, invalidate/reclaim | Edit source, call a model, run an arbitrary command, or claim external success |
| External runner host | Create assigned workspace; provide approved tools; capture candidate commit/Git/build/test facts; call lease-scoped authenticated workflow/ingestion protocol; return bounded observed feedback | Give the agent database credentials, bypass policy, or convert an agent assertion into evidence |
| Implementor agent | Edit only its assigned isolated workspace, create candidate commits, invoke runner-provided tools, and report/request validation checkpoints | Directly write workflow/Vector storage, self-approve, self-review, or claim proof |
| Phase 02 ingestion | Persist normalized independently captured observations | Execute the tool/subprocess it records |

## Initial implementation capability

The only write-capable agent role needed for the Phase 06 happy path is the
**implementor**. Its input is a deterministic immutable context bundle and stop
contract for exactly one leased planned-commit version. The runner profile declares:

- permitted repository root/worktree or container boundary and exact base revision;
- allowed tool/command categories and denied secret/environment/network behavior;
- wall-clock, token, cost, output, and context limits;
- required validation command identities and capture policy;
- model/provider/profile version; and
- cancellation, heartbeat, and result-submission behavior.

The implementor’s returned result is a structured, untrusted observation. It may name
claimed changed paths, requested tools, a candidate commit, validation requests,
claimed command outcomes, blockers, and next action. It reports only to the runner; it
does not close the planned commit or submit to Vector directly.

## Runner observation and result submission

The host independently captures the pre-run snapshot, assigned base revision,
workspace identity, actual candidate OID/diff/changed paths, approved command
start/end/exit outcomes, safe artifact digests/locators, and post-run snapshot. It
submits each observed candidate/validation checkpoint through existing Phase 02
snapshot/run/result ingestion with source idempotency, then submits the resulting
receipt references through its lease-scoped Workflow capability.

If an external action completed but the capture/ingestion acknowledgement is absent,
the runner records `executed-not-recorded`; it retries only the exact observation
ingestion and must not repeat the unknown side effect. A captured passing exit code is
an observed result, not automatically proof or acceptance. On a captured required-test
failure within policy repair budget, the runner supplies only bounded redacted observed
feedback to the implementor; the next repair creates a new candidate commit. The
workflow attempt can become `candidate-complete` only after required observations are
durably ingested.

## Deterministic context compiler, not a role

Planning roles or humans may use inference to propose the finalized execution package
before dispatch. The final-handoff compiler runs after that package is finalized and
before a lease is offered or while the target is prepared. It is not an LLM session and
is not named in a role command. It deterministically validates, resolves, redacts, and
renders the exact finalized package plus selected instructions, validation contract,
stop conditions, policy version, and attempt budgets. It reports `compiled`, `blocked`,
or `stale` with exact IDs, omissions, watermark, compiler version, and rendered-content
digest; it does not silently re-synthesize the package.

## Deferred Phase 07 roles

Phase 07 may introduce one focused agent responsibility at a time:

- a decomposer that proposes bounded planned-commit successors for one work item;
- an explorer that proposes one cited design brief and explicit unanswered questions;
- an independent reviewer that evaluates a candidate result against fixed criteria.

None receives human authority. The human clarification flow remains a human-attributed
action; a monitor or summarizer remains read-only operator commentary.