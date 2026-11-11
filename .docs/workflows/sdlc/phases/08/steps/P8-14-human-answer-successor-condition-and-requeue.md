# Step P8-14 — Coordinate human answer, successor, condition satisfaction, and requeue

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-14`. Workflow mapping: §§35–37, 46–47, 51–55, and 58–59.

Prerequisites: P8-08 bounded reconciliation, P8-11 pull-worker/manifest lifecycle, and P8-13 persisted
clarification/inbox/wait are proven. P8-14 accepts the human transition, creates/updates exact SDLC successors,
emits a generic condition notification, and relies on P8-08/P8-11/P8-12 for requeue/fresh session. It does not
resume a transcript, make an agent answer, run implementation evidence (P8-15), or review/accept work.

## Required reading

1. [`../todo.md`](../todo.md) P8-14, answer/resume/successor coverage entries, dependency chain, and deferred
   notification/session-continuation scope; P8-06 through P8-13 final contracts.
2. [`../../07/README.md`](../../07/README.md), [P7-07](../../07/steps/P7-07-human-inbox-and-readiness-unblocking.md),
   [P7-13](../../07/steps/P7-13-hello-world-automation-pipeline.md), and Phase 07 independent review rules.
3. `modules/sdlc/src/{ClarificationCommands,HumanInboxCommands,HumanInboxProvider,ClarificationGateCommands}.mjs`,
   P8-07 successor/package providers, P8-13 coordinator, exact traceability provider, and schema definitions.
4. P8-06 wait/condition contract, P8-08 reconciliation/notification contract, P8-09 Worker Control Facade,
   P8-11 manifest/pull worker, and P8-12 fresh-session lifecycle.
5. Existing record version/CAS, relationship/mutation-plan services, workflow target/projection/attempt services,
   Phase 07 inbox/Hello World audits, and process audit fixture rules.

## Objective

Implement the human-only durable clarification answer path. It validates the intended human and exact open
clarification/wait, persists the answer as a versioned SDLC successor, materializes or updates the exact
selected-language successor work/package/target records defined by P8-07, and emits one idempotent generic
condition-satisfied notification. P8-08 then reevaluates only affected registered targets; if hard gates pass,
P8-11 later claims and P8-12 starts a fresh compatible session.

A human answer is a domain mutation and provenance event, not direct queue/lease/session authority. It never
silently retargets immutable prior work, reactivates the waiting attempt's lease, creates automatic acceptance,
or assumes answer means `auto-dispatch`. There is no callback/webhook and no same-session continuation.

## Required answer/successor contract

The public human answer DTO must carry exact clarification/question/wait references, expected record version/CAS,
human actor identity, answer value/declared language normalization, source idempotency/correlation, and any
required human explanation. The result returns exact answer successor reference, successor work/package/target
references (created/reused), condition-notification receipt, and readiness/requeue status as `pending` rather than
an assumed queue/claim.

Define atomicity/recovery across answer record update, successor materialization, and condition notification:
prefer one domain mutation plan/transaction where safe; otherwise persist an outbox-like generic/domain event with
idempotent delivery so restart cannot lose or duplicate re-evaluation. Do not add module DDL; any generic durable
event/outbox capability is a separately justified core migration. The same answer request replays unchanged;
changed input/key conflicts. Answer action must be accepted once only for an open exact question/wait.

Reject before mutation or compensate safely for agent/service actor, wrong human, wrong namespace, stale expected
version, closed/deferred/rejected/cancelled question/wait, unsupported/ambiguous language alias, missing/stale
P8-07 package/profile/scope inputs, foreign target, duplicate different answer, or an attempt to set queue/lease/
review/acceptance fields. A rejected answer must not create successor records, dirty markers, projections, queue
entries, leases, manifests, or sessions.

## Numbered delivery steps

1. **Design end-to-end answer transaction.** Define versioned clarification successor payload, language
   normalization/option policy, exact affected refs, successor identity/digest/update policy, event/condition
   receipt, idempotency/CAS, retry/restart behavior, and safe client result. State explicit ownership: client
   presents/submits; SDLC validates/persists; Workflow accepts condition notification/reconciles; runner later
   starts fresh work. Do not rely on caller-provided readiness booleans.
2. **Implement human transition and successor coordinator.** Replace/complement the current pure inbox
   transition with a durable SDLC service/command/agent-safe-client façade that loads exact current state,
   validates human authority, updates clarification append-only, creates/reuses successor work/planned-commit/
   package records through generic facades, preserves U1/U2 mappings, and emits idempotent P8-06 condition
   satisfaction. Keep executor/worker model credentials outside this path.
3. **Integrate condition notification, not direct enqueue.** Deliver the exact condition receipt to P8-08.
   Mark only declared targets dirty and return scheduled/pending reconciliation state. P8-08 decides queue
   projection; P8-11/P8-12 create a fresh session only after a compatible future claim. Do not reactivate the
   original waiting lease or reuse its agent transcript.
4. **Focused tests.** Prove correct human answer creates one clarification successor and selected-language
   successor package/work/target with exact provenance; replay is idempotent; P8-08 sees one condition; stale,
   wrong-human/agent, invalid language, duplicate conflict, closed wait, missing scope/profile/package, and
   delivery failure are non-mutating or safely recoverable. Prove unrelated target remains unchanged, no immediate
   queue/lease/session assertion, and fresh-session request requires later requeue/claim. Each rejection includes
   named read-after-rejection record/relationship/event/dirty/projection/queue/lease assertions.
5. **Strict PostgreSQL answer/resume audit.** Register a Phase 08 audit with generated question/wait/intended
   human/target fixtures. Prove agent question → human-only answer → immutable successor(s) → idempotent condition
   notification → dependency-only P8-08 re-evaluation/requeue → later P8-11 fresh-session eligibility. Prove
   wrong human/agent/stale/invalid/cancelled/duplicate paths, restart delivery/recovery, no unrelated target
   advancement, and teardown/absence. Do not invoke a real model or Git here.
6. **Validate and commit.** Run focused SDLC/core integration tests, schema/catalog/typecheck/lint, migration/
   outbox checks if added, audit manifest/matrix coverage, strict audit, and `git diff --check`; record evidence
   in dossier and commit only P8-14 artifacts. **Proposed commit message:**
   `P8-14: Resume workflow after human clarification`

## Implementation notes

- Existing `HumanInboxProvider.transition()` checks human actor/intended answerer and returns invalidation refs,
  but it does not persist records, create successors, notify reconciliation, or own an atomic lifecycle. Reuse its
  human-only rule rather than treating its pure return value as durable completion.
- Existing clarification commands create successor versions but their generic `answer` field lacks selected-language
  policy, wait correlation, successor package creation, and notification semantics. Add closed contracts instead
  of smuggling policy into untyped answer payload.
- A notification may trigger bounded reconciliation, but no answer is a queue insertion primitive. Preserve the
  current queue-as-readiness-projection model and repository-write-scope constraints.

## Explicit non-goals

Do not send external notifications/webhooks, restore or continue an old Cline transcript, directly claim/lease a
successor, run an agent/IsolatedRunner, ingest Phase 02 evidence, independently review/accept work, or allow a
human answer to bypass stale/missing readiness gates.

## Definition of done

`P8-14` is `proven` only when strict PostgreSQL evidence proves only the intended human can transform one exact
open agent question/wait into immutable selected-language successors and one recoverable condition signal, yielding
only dependency-scoped reconciliation/requeue eligibility and a future fresh-session path—not direct execution or
acceptance.
