# Step P8-13 — Persist an agent-proposed clarification and enter human wait

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-13`. Workflow mapping: §§35–37, 46–47, and 53–55.

Prerequisites: P8-06 generic wait, P8-07 SDLC clarification target/language policy, P8-11 manifest/pull
worker, and P8-12 restricted live session are proven. The clarification-author session may now propose one
question through its listed role tool. P8-13 persists the proposal, links it to a wait, and makes it readable
in the existing inbox; it does not accept answers/materialize successors (P8-14) or run implementation.

## Required reading

1. [`../todo.md`](../todo.md) P8-13, agent-question/inbox/wait coverage entries and dependency chain; final
   contracts for P8-06/P8-07/P8-11/P8-12.
2. [`../../07/README.md`](../../07/README.md), [P7-07](../../07/steps/P7-07-human-inbox-and-readiness-unblocking.md),
   [P7-09](../../07/steps/P7-09-focused-design-explorer-role.md), and
   [P7-13](../../07/steps/P7-13-hello-world-automation-pipeline.md).
3. `modules/sdlc/src/{ClarificationCommands,HumanInboxCommands,HumanInboxProvider,ClarificationGateCommands,FocusedRoleProviders}.mjs`,
   clarification schema definition/audit provider, and P8-07 role/target providers.
4. P8-10 descriptor/executor contracts, P8-11 manifest, P8-12 Cline adapter, P8-06 wait service, and P8-09
   Worker Control Facade.
5. `src/core/workflow/contracts.ts`, relevant record/relationship facades, Phase 02 record version/CAS behavior,
   clarification/inbox tests, `scripts/test/phase7_inbox_test.js`, and audit manifest conventions.

## Objective

Implement the one bounded clarification-author role operation that turns a schema-valid, manifest-authorized
agent question proposal into a durable SDLC clarification request and the matching generic P8-06 human wait.
The client obtains the question through the existing authority-filtered inbox read surface. This is the first
agent-driven language-question flow: the agent proposes the question; policy/hard validation decides whether it
persists; a human later answers through P8-14.

No agent output answers, approves, defers, rejects, finalizes, queues, or completes work. The runner host—not
the agent—uses the Worker Control Facade to atomically enter wait/release the lease after durable question
persistence. The agent must never receive an answer transition command or raw workflow capability.

## Required proposal/persistence contract

Define a closed request/result schema for the `sdlc.clarification-author` operation. A valid proposal contains:

- exact manifest/attempt/profile/context/target and host session correlation (validated host-side, not trusted
  solely from agent arguments); source idempotency/digest;
- one bounded question ID/text/rationale, required flag, policy-selected answer format and supported language
  options/normalization, intended human answerer, exact affected references, and gate/block relationship;
- explicit uncertainty/assumptions where allowed, bounded length/counts, and no answer/disposition field;
- returned clarification request exact reference, question ID, inbox-safe presentation DTO, wait ID/state, and
  non-authority/provenance metadata.

Validate against exact P8-07 language/target policy, selected descriptor/profile/capability, active manifest/
lease/context, expected work scope, and current clarification state. Normalize only declared aliases. Reuse an
identical accepted proposal idempotently; reject changed source key, multiple question attempts for a one-question
policy, unsupported language/default, missing/wrong human, stale target/context/manifest/lease, duplicate open
question, agent self-answer fields, arbitrary record references, oversized text, and any proposal after wait/
clarification resolution. A rejection cannot create/update clarification, wait, successor, queue, candidate, or
review state.

## Numbered delivery steps

1. **Design transaction and authority boundary.** Reconcile current `sdlc clarify ask` record lifecycle with
   P8-06 wait state. Specify operation ownership, canonical proposal digest, exact request/record identity,
   source idempotency, clarification-to-attempt/wait linkage, two-phase recovery if record persistence and generic
   wait cannot share a transaction, and crash reconciliation. Prefer a coordinator that can atomically persist
   through generic facades/transaction plan only when the existing boundary safely supports it; never claim an
   uncoordinated partial state is successful.
2. **Implement narrow SDLC executor/coordinator.** Add only the P8-10 declared clarification-author operation
   and its host-scoped executor. Validate/normalize proposal, create/reuse versioned clarification record with
   agent/profile/attempt/context provenance, and produce an inbox-safe DTO. Have the host call P8-09/P8-06
   `enterWait` with the persisted exact condition; on failure, execute documented compensation/recovery and do
   not leave a hidden active lease/question mismatch.
3. **Expose client read through existing inbox semantics.** Extend/compose `HumanInboxProvider`/commands only
   enough to query durable persisted clarification requests by exact namespace/intended human/wait correlation,
   with stable ordering/watermark and bounded fields. Do not trust caller-supplied arbitrary question arrays as
   the durable source for this new path, and do not turn inbox listing into an answer authority.
4. **Focused tests.** Prove valid one-question proposal persists exact provenance and creates a linked inactive-
   lease wait; agent tool input cannot supply foreign target/profile/session/answer; wrong/expired manifest,
   stale token/context, invalid language/alias, bad intended human, duplicate/conflicting proposal, second open
   question, and wait failure are rejected/compensated. Prove inbox visibility only to intended human/namespace,
   safe ordering, and no answer/requeue/acceptance. Every rejection includes named read-after-rejection record,
   wait, lease, queue, and successor assertions.
5. **Strict PostgreSQL/Cline audit.** Register a Phase 08 audit with generated target/profile/worker/manifest
   fixtures and deterministic restricted Cline fake/tool invocation. Prove agent question → durable
   clarification/inbox item → atomically released `waiting-for-human` attempt; no worker allocation remains;
   no agent answer/approval/CLI access; replay/restart recovery; authority partition/no leak; teardown/absence.
   Do not use a real model here; P8-18 proves real-agent behavior.
6. **Validate and commit.** Run focused SDLC/core/adapter tests, schema/catalog/typecheck/lint, audit manifest/
   matrix checks, strict audit, and `git diff --check`; update dossier evidence and commit only P8-13 artifacts.
   **Proposed commit message:** `P8-13: Persist agent clarification wait`

## Implementation notes

- Current `sdlc clarify ask` derives an ID from title/questions and allows generic actor input. It cannot be
  directly exposed as the agent operation because it lacks P8 attempt/profile/manifest validation and durable
  wait coordination. Reuse record lifecycle semantics, not its broad command authority.
- Current `HumanInboxCommands` accepts caller-provided question data and `HumanInboxProvider.transition()` is a
  pure evaluator. P8-13 must add durable read composition without accidentally allowing an agent/client to forge
  an inbox item or transition.
- `waiting-for-human` is generic P8-06 state; clarification request content/language policy is SDLC. Preserve
  this split in storage, errors, and audit assertions.

## Explicit non-goals

Do not accept/defer/reject an answer, create a successor/package, reconcile/requeue, send notifications/webhooks,
launch an implementor, invoke repository tools, ingest evidence, let an agent call the Vector CLI, or give an
agent/descriptor acceptance authority.

## Definition of done

`P8-13` is `proven` only when strict PostgreSQL/Cline-adapter evidence proves one allowed clarification-author
agent tool call can safely create/replay a policy-valid durable question visible to its intended human and enter
an exact linked no-lease human wait, while every foreign/stale/invalid/answer-like action fails closed without
successor, queue, evidence, or authority side effects.
