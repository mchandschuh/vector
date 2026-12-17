# Intake as work queue definitions

> **The v3 design governs.** Where this document differs from the v3 design, [10-intake-and-hot-upgrade.md](10-intake-and-hot-upgrade.md) governs. The replacement decisions are in "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md). The text below is kept unchanged for its rationale.
>
> The amendment of row "02 G5, G6, G11 and G12" stands under each of those four headings below.

Labels (**Exists**, **Proposed**, **Inferred**, **Unverified**) are defined in [README.md](README.md).

Work queue definitions are responsible for all automated work in Vector, deterministic and agentic. This
document expresses every intake stage as one definition, says what the existing queue does for it, and
names what the queue cannot express yet with the generalization that would let it.

## The machinery that exists

| Part | What it does | Source |
| --- | --- | --- |
| Definition | A module contributes an `AgentWorkDefinitionContribution`: a definition (triggers, targets, graph access, bounds, tools, workspace, freshness, scheduling, output contract) plus components (context, system prompt, prompt, optional target discovery, validator, materializer, question route) | `src/core/agentWork/contracts.ts:92-109`, `:152-167` |
| Admission | Validates the contribution, binds target and readiness providers, requires every component id to start with the module id, and computes a descriptor digest over the normalized definition | `src/core/agentWork/AgentWorkDefinitionAdmission.ts:84-131`, `:99` |
| Activation | Each admitted definition is activated for a namespace with a journal cursor that starts at the current head | `src/core/agentWork/activation.ts:111-134`; `src/server/agentWorkReadinessCycle.ts:158`; tables in `src/core/storage/postgres/sql/051_agent_work_definition_activation.sql` |
| Discovery | Each cycle reads journal changes after the cursor, keeps those whose event and logical type match the definition's triggers, optionally expands one change into several source records through the definition's target discovery handler (at most `targets.maxTargetsPerSourceChange`), and resolves each to an exact-version target | `src/server/agentWorkReadinessCycle.ts:147-200`, `:192`, `:196` |
| Target registration | Stores the exact target identity (namespace, logical id, record id, version) per provider | `037_workflow_target_registration.sql` |
| Readiness | A provider returns a decision for the exact target. Only the outcome `auto-dispatch` produces a queue entry; any other outcome is recorded as a projection and not queued | `src/core/workflow/contracts.ts:272-285`, `:294-300`; `src/core/workflow/PostgresWorkflowProjectionRepository.ts:45`, `:81` |
| Queue | One active entry per exact target | `038_workflow_readiness_projection.sql:47-63` |
| Claim and lease | A worker claims an entry, which deactivates it; it heartbeats; an expired lease marks the attempt `expired` and reactivates the entry; a release can requeue | `039_workflow_attempt_leases.sql`; `src/core/workflow/PostgresWorkflowAttemptRepository.ts:49`, `:83-86`, `:112` |
| Attempt states | `leased`, `waiting-for-condition`, `completed`, `failed`, `released`, `expired`, `cancelled`, `executed-not-recorded` | `045_workflow_waits.sql:3` |
| Worker routing | A target's execution requirement names a profile and the capability ids a worker must hold | `src/core/workflow/contracts.ts:181-189`; `043_workflow_worker_registrations.sql`, `044_workflow_capability_claims.sql`, `048_workflow_target_execution_requirements.sql` |
| Context | A context bundle records safe provenance of what the attempt was given; rendered context is not stored | `040_workflow_context_bundles.sql:1-2` |
| Execution | Two worker modes: `cline-compatibility` and `structured-completion`. The structured mode is unavailable unless a runtime module is configured | `src/runner/AgentWorkerExecutionMode.ts:1`; `src/runner/AgentWorkerRuntimeFactory.ts:60-69`, `:92` |
| Final output | The model's output is normalized: it must be one JSON document that echoes the definition identity, the input references and the input digest, names an allowed outcome kind, and validates against the definition's result schema | `src/core/agentWork/finalOutput.ts:42-73` |
| Materialization | The validator accepts or rejects; then outcome `question` enters a wait, and `proposal`, `finding`, `recommendation`, `blocked` and `no-op` go to the definition's materializer, which executes a mutation plan. A receipt keyed by the source idempotency key makes a repeat a no-op | `src/core/agentWork/materialization.ts:112-141`; `054_agent_work_materialization_receipts.sql` |
| Wait | A leased attempt can enter a wait on an opaque condition. Satisfying it releases the attempt and reactivates the queue entry | `045_workflow_waits.sql`; `src/core/workflow/WorkflowWaitRepository.ts:41-52` |
| Condition notification | A provider's `findDirtyTargets` maps changed references to registered targets, which are marked dirty for re-evaluation | `src/core/workflow/WorkflowReconciliationService.ts:10-24`; `047_workflow_condition_notifications.sql` |
| Repository independence | The queue stores no repository and no branch | `056_workflow_queue_without_repository_scope.sql` |

The planned direction is `.docs/work-queues/work-queue-dispatch-refactor.md`: a declarative
`WorkQueueDispatchDefinition` (YAML or JSON) with a named defaults profile, parameterized target and
readiness providers, a `shell` invocation, and attempt dispositions `complete`, `release`, `fail`,
`executed-not-recorded`. It "replaces `AgentWorkDefinition` as the general concept", with existing
definitions adapted "with an invocation kind of `agent`" (lines 60 to 62). None of it is implemented: no
file under `src/` or `tests/` contains `WorkQueueDispatch`.

## How an item moves

Every definition follows the same pattern, and it needs nothing the queue does not already have except
where the next section says so:

1. **Trigger.** The definition triggers on `record-created` and `record-version-created` for one logical
   type (`intake-item`, `vocabulary-gap` or `human-question`).
2. **Target.** The exact version named by the journal change. The queue does not retarget to a newer
   version (dispatch refactor, "Events and target selection").
3. **Readiness.** `auto-dispatch` when the version is current and `/payload/state` is the state the
   definition handles; any other outcome otherwise. The dispatch refactor's proposed
   `core.readiness.record` provider with a `fields` check is exactly this.
4. **Work.** The worker claims the entry under a lease and runs the definition's invocation.
5. **Result.** The work writes one new version of the target record with the next state, through one
   Vector command that is idempotent on the target's exact version. That write is the journal change
   that triggers the next definition.
6. **Disposition.** `complete` on success. A retryable failure is `release`. A failure after the bound is
   `fail`, and the work first writes the `failed` state on the item so that the failure is visible in the
   record and not only in the attempt.

Because the result of a stage is a new version, and a stage's readiness accepts only its own state, no
definition can run twice on the same step, and a stale queue entry for an old version is never
`auto-dispatch` (freshness mode `current-target-required`,
`src/core/agentWork/contracts.ts:72-75`).

## The definitions (all Proposed)

D is deterministic work: no model is called. A is agentic work: a model produces a structured output that
is validated before anything is written.

| Definition | Kind | Trigger and state | Work | Writes |
| --- | --- | --- | --- | --- |
| `intake.receive` | D | `intake-item` in `submitted` | Compute the content digest; look for a duplicate | `received` or `rejected` |
| `intake.normalize` | D | `intake-item` in `received` | Check the media type; run the configured extractor for non-text; apply size bounds | `normalized` or `rejected` |
| `intake.match` | D | `intake-item` in `normalized` | Declared type and module rules; validate structured payloads against candidate schemas | `classified` (a rule decided) or `needs-model` |
| `intake.classify` | A | `intake-item` in `needs-model` | Choose among installed record types, extract a payload, or report that none fits and what would | `classified` |
| `intake.decide` | D | `intake-item` in `classified` | Validate the extracted payload against the schema; apply thresholds | `ready`, `awaiting-answer` (and a `human-question`), `unfit`, `rejected`, or child items for a split |
| `intake.gap-match` | A | `intake-item` in `unfit` | Compare the missing vocabulary with open gaps; join one or describe a new one | `held` (and a new `vocabulary-gap` or a new version of an existing one) |
| `intake.gap-plan` | A | `vocabulary-gap` in `open` | Decide extension or new module; write the request text | gap `planned` or `new-module-approved`, or a `human-question` and gap `awaiting-answer` |
| `intake.gap-file` | D | `vocabulary-gap` in `planned` | File the request in the module repository with `sdlc work-item new --file`, once | gap `requested` with the work-item id |
| `intake.gap-observe` | D | A `module-release` becoming `active`; a change of a schema or relationship-definition record in the namespace; a schedule | Check whether the gap is covered by the installed, confirmed vocabulary | gap `covered`, `stalled` (and a `human-question`), or no change |
| `intake.resume` | D | `vocabulary-gap` in `covered` | Write a new `normalized` version for each item held on the gap, in bounded batches | items `normalized`; gap `closed` when none remain |
| `intake.persist` | D | `intake-item` in `ready` | One mutation plan: the domain record and its provenance edge | `persisted` |
| `intake.link-find` | D | `intake-item` in `persisted` | Explicit references, required edges, candidate search | `link-candidates` or `linked` |
| `intake.link-judge` | A | `intake-item` in `link-candidates` | Give each candidate edge a verdict and a confidence | `link-judged` |
| `intake.link-apply` | D | `intake-item` in `link-judged` | Create edges above the threshold, proposals below it, a question for an orphan | `linked` |
| `intake.question-apply` | D | `human-question` in `answered` | Carry out the answer's action on the item or gap it blocks | question `resolved`; the item or gap in its next state |

### The module release loop

Nine more definitions carry a module repository's completed work into the running instance. They are
named `module.*` because installing releases is a runtime concern with intake as one consumer. Each is
described in [09-module-release-loop.md](09-module-release-loop.md).

| Definition | Kind | Trigger and state | Work | Writes |
| --- | --- | --- | --- | --- |
| `module.source-create` | D | `vocabulary-gap` in `new-module-approved` | Create a module repository from a template, bind it to sdlc, register it | a `module-source`; gap `planned` |
| `module.source-observe` | D | A schedule; a `module-source` with `observeRequested` | Read the primary branch of the registered checkout; record request statuses on gaps; detect a changed module tree | a `module-release` in `detected`; gap request status |
| `module.release-fetch` | D | `module-release` in `detected` | Export the commit into the module store; compute the tree integrity | `fetched` |
| `module.release-verify` | D | `module-release` in `fetched` | Trust verification, preflight, installation into a scratch namespace and against each real namespace, all rolled back | `verified`, `incompatible` or `rejected` |
| `module.compat-plan` | A | `module-release` in `incompatible` | Analyse the incompatibility; write the request back to the repository or the question for a person | `rejected` and a request, or `awaiting-answer` and a `human-question` |
| `module.release-install` | D | `module-release` in `verified` or `plan-approved` | Install in each namespace; swap the runtime generation | `installed` |
| `module.release-confirm` | D | `module-release` in `installed` | Validate and diagnose each installation; health; one read per type | `active` or `confirm-failed` |
| `module.release-rollback` | D | `module-release` in `confirm-failed` | Install the previous release again; swap back | `rolled-back`, or `suspect` and a `human-question` |
| `module.release-report` | D | `module-release` in `rejected` or `rolled-back` | File a request in the module repository with the failed check, once | `reported`, or a `human-question` after repeated failures |

In total: twenty-four definitions, nineteen deterministic and five agentic.

### How the queue handles a deterministic definition

Today it cannot (G1 below). With the dispatch refactor, a deterministic definition is a dispatch
definition whose invocation is a shell command that calls one Vector command with the claimed target:

```yaml
# Proposed; follows the format of .docs/work-queues/work-queue-dispatch-refactor.md
apiVersion: vector.dev/work-queue-dispatch/v1
kind: WorkQueueDispatchDefinition
id: intake.receive
version: 1.0.0
description: Compute the digest of a submitted intake item and detect duplicates.
defaults: work-queue.standard
events:
  with:
    logicalTypes: [intake-item]
readiness:
  use: core.readiness.record
  with:
    logicalTypes: [intake-item]
    requireCurrent: true
    fields:
      /payload/state: { in: [submitted] }
invoke:
  kind: shell
  command: vector
  arguments: ["--json", "intake", "stage", "receive", "--input", "${work.input.file}"]
  environment:
    VECTOR_SERVER_ENDPOINT: "${runtime.vector.endpoint}"
```

- Admission expands the defaults, resolves the providers, and digests the definition (dispatch refactor,
  "Default extraction and normalization").
- Leasing is unchanged: claim, heartbeat, expiry.
- Disposition comes from the exit code: zero is `complete`, non-zero is `fail`, a timeout or lease loss
  is `executed-not-recorded` (dispatch refactor, "Standard defaults").
- There is no materialization step. The command performs the write itself ("Shell-owned mutations"). The
  dispatch refactor states that a partial mutation is not rolled back by the queue ("Transaction and
  rollback boundary"). Each `vector intake stage <name>` command (**Proposed**) therefore does all of its
  writes in one transaction or one mutation plan, keyed on the target's exact version, so that a repeat
  after `executed-not-recorded` changes nothing.

### How the queue handles an agentic definition

This path exists today as AgentWork, and the dispatch refactor keeps it as invocation kind `agent`:

- **Definition.** `workspace.mode: 'none'` and `networkPolicy: 'none'` (`contracts.ts:67-70`): the
  classifier needs no repository and no tools (`toolOperationIds: []`). `freshness.mode:
  'current-target-required'`. `output.allowedOutcomeKinds: ['proposal', 'blocked', 'no-op']`.
- **Context component.** Builds the bounded input: the item's normalized content and the vocabulary
  catalog of the namespace ([03-classification-and-fit.md](03-classification-and-fit.md)). Bounds such as
  `maxContextBytes` and `maxRenderedPromptBytes` (`contracts.ts:36-46`) limit it; an item that does not
  fit is `blocked`.
- **Structured completion.** The result schema is the definition's `output.resultSchema`; the normalizer
  rejects any output that is not one valid document (`finalOutput.ts:42-73`).
- **Validator component.** Deterministic checks on the output before anything is written: every
  candidate type exists in the catalog that was given, confidences are in range, the payload is an
  object.
- **Materializer component.** Executes one mutation plan that writes the next version of the target with
  the model's proposal. It decides nothing: for `intake.classify` it always writes `classified`, and
  `intake.decide` judges the proposal.
- **Receipts.** The final-output receipt and the materialization receipt
  (`053_agent_work_final_output_receipts.sql`, `054_agent_work_materialization_receipts.sql`) record
  which model produced which output for which exact input.

Intake's agentic definitions do not use the `question` outcome. Whether to ask a human is decided by
deterministic work from the model's proposal, and the question is a record
([06-human-questions.md](06-human-questions.md)). This keeps one way to hold an item (its state) instead
of two (a state and a waiting attempt).

## What the queue cannot express yet

Each gap names what intake needs, what exists, and the proposed generalization. "Dispatch refactor" means
`.docs/work-queues/work-queue-dispatch-refactor.md`.

### G1. Deterministic work

- **Need.** Nineteen of the twenty-four definitions call no model.
- **Today.** A definition must name a model selection (`AgentWorkDefinitionAdmission.ts:88`) and supply
  context, system prompt and prompt components (`:104-106`). The worker has two modes, both model-driven
  (`AgentWorkerExecutionMode.ts:1`).
- **Proposed.** The dispatch refactor's `invoke.kind: shell` with exit-code dispositions. This is
  already the planned direction; intake adds no requirement to it beyond G9.

### G2. Declarative definitions and a parameterized record readiness provider

- **Need.** Twenty-four definitions that differ mostly in one state value.
- **Today.** Readiness providers are code supplied by a module (`contracts.ts:294-300`).
- **Proposed.** The dispatch refactor's definition format and its `core.readiness.record` provider with
  `fields` checks. Already planned.

### G3. Definitions owned by the core

- **Need.** Intake is part of the runtime, so its definitions ship with Vector.
- **Today.** Definitions come from a loaded module (`agentWorkReadinessCycle.ts:122-131`), and component
  ids must start with the module id (`AgentWorkDefinitionAdmission.ts:99`). The core module has a
  catalog and schemas but no entrypoint (`modules/core/`), so it contributes no definitions. The dispatch
  refactor loads a definition "from a verified module release".
- **Proposed, new.** The core module may ship dispatch definitions (for example under
  `modules/core/work-queues/`), admitted with module id `core` and the integrity of the shipped tree.
  The alternative is a module of its own for intake's definitions; see open question 2 in
  [07-roadmap.md](07-roadmap.md).

### G4. More than one namespace

- **Need.** Items are received in whichever namespace the submitter names.
- **Today.** The readiness cycle processes one namespace, from `VDB_AGENT_WORK_NAMESPACE` or `default`
  (`agentWorkReadinessCycle.ts:115`).
- **Proposed, new.** Activation per namespace for every namespace in which a definition's module is
  installed. The activation and cursor tables are already keyed by namespace (`activation.ts:15-40`), so
  this changes the cycle, not the schema. **Inferred** from those types; the tables' keys were not read.

### G5. Waiting for a module version to be installed

> **Amendment by the v3 design** (row "02 G5, G6, G11 and G12" of "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md)): Observe scheduled tag inventory and local confirmation, drain every entry point and separate the privileged verifier from live admission.

- **Need.** Held items continue when the vocabulary they wait for is installed.
- **Today.** Three mechanisms come close, and none is sufficient:
  1. *Journal triggers.* Module installation writes schema records with direct SQL and appends no journal
     change (`src/core/modules/PostgresModuleInstallationService.ts:117-137`; the file contains no
     reference to the journal), and it records the installation in `installed_modules`
     (`src/core/modules/PostgresModuleInstallationRepository.ts:32`). The queue therefore never sees an
     installation.
  2. *Waits.* A wait belongs to a leased attempt (`045_workflow_waits.sql:9`), and AgentWork enters one
     only for the `question` outcome, which requires human authority (`materialization.ts:127`, `:135`).
     The wait facade has no way to find waits by condition (`contracts.ts:454-458`), although an index
     on the condition exists (`045_workflow_waits.sql:34`).
  3. *Condition notifications.* `acceptConditionSatisfied` marks dirty the targets a provider returns
     (`WorkflowReconciliationService.ts:10-24`), but nothing calls it at installation.
- **Proposed, new.** Installation appends a journal change for every schema and relationship-definition
  record version it writes (they are record versions already) in the installation transaction, with
  causation kind `core-operation` (`src/core/journal/GraphChangeJournal.ts:5`). `intake.gap-observe`
  triggers on those logical types and, through its target discovery handler, targets the open
  `vocabulary-gap` records of the namespace. No wait and no new table are needed, and any other
  definition that cares about vocabulary changes gets the same signal.
- **Not chosen.** Holding each item as a waiting attempt. It would keep one attempt and one wait row per
  held item for as long as a module takes to build, tie the hold to wait expiry
  (`WorkflowWaitService.reapExpired`), and need a new "satisfy every wait on this condition" operation.

### G6. Work that starts on a schedule

> **Amendment by the v3 design** (row "02 G5, G6, G11 and G12" of "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md)): Observe scheduled tag inventory and local confirmation, drain every entry point and separate the privileged verifier from live admission.

- **Need.** Nothing that happens in a module repository produces a change in Vector: not a completed
  work item, not a rejected one. `module.source-observe` is how Vector learns of both
  ([09-module-release-loop.md](09-module-release-loop.md), section 2), and it has no record event to
  start from. Open questions and long-held items also need a periodic look. With installation
  automated, this generalization is on the critical path.
- **Today.** Triggers are record and relationship events only (`contracts.ts:15-20`). The dispatch
  refactor's standard profile has the same event source, `core.events.record-changes`.
- **Proposed, new.** A second event source, `core.events.schedule`, that produces a discovery pass for a
  definition at an interval, with the definition's target discovery selecting the records to look at.
  Until it exists, the observation runs when something writes a new version of the `module-source`
  record: the wake-up command `vector module source observe`, called by a line in the module
  repository's `post-merge` hook or by a person.

### G7. Work that must run where the module repositories are

- **Need.** `intake.gap-file` runs an sdlc command in a module repository's checkout;
  `module.source-create`, `module.source-observe`, `module.release-fetch` and `module.release-report`
  read or write there and
  write the module store. `docs/development-vector-http.md` describes the Vector
  service as a container that mounts only the staged module tree read-only; whether it can reach the
  repositories was not checked (**Unverified**) and it should not need to.
- **Today.** Workers pull work from the server over its endpoint
  (`src/runner/AgentWorkerRuntimeFactory.ts:72-77`), so a worker can run on the host. A target's
  execution requirement names the capability ids a worker must hold (`contracts.ts:181-189`).
- **Proposed.** A dispatch definition can state required capabilities (the dispatch refactor does not
  mention them), for example `host.module-repositories`, so that only a host worker claims these
  definitions.

### G8. The agent invocation without a repository or tools

- **Need.** Structured completion with no workspace, for five definitions.
- **Today.** The contracts allow it (`workspace.mode: 'none'`), and `StructuredAgentWorkerExecutor`
  exists (`src/runner/StructuredAgentWorkerExecutor.ts:79`), but the default worker cannot run it:
  `structuredCompletion` throws `AGENT_WORKER_STRUCTURED_COMPLETION_RUNTIME_UNAVAILABLE` unless
  `VECTOR_AGENT_WORKER_RUNTIME_MODULE` supplies a factory (`AgentWorkerRuntimeFactory.ts:60-69`, `:92`).
- **Proposed.** A built-in structured-completion runtime over the `llm` dependency (`package.json:154`),
  kept as the dispatch refactor's `invoke.kind: agent`. Whether the AgentWork layer stays at all is
  review item 12 of the release plan; intake needs its output contract, normalizer, validator and
  materializer, and nothing of its SDLC-specific history.

### G9. One command, one transaction

- **Need.** A deterministic stage must not leave half of its writes behind.
- **Today.** Mutation plans are atomic and idempotent (`src/core/mutations/contracts.ts:35`, `:46`). The
  dispatch refactor gives a shell process no transaction across commands.
- **Proposed.** A rule for intake's stage commands, not a queue change: each performs exactly one
  mutation plan. The dispatch refactor's later "work-session protocol" is not required.

### G10. One change that concerns many records

- **Need.** A covered gap may release hundreds of held items; a split may create several children.
- **Today.** Discovery expands one change into at most `maxTargetsPerSourceChange` targets
  (`agentWorkReadinessCycle.ts:196`). A split needs nothing more: each child record's creation is its
  own journal change.
- **Proposed.** No queue change. `intake.resume` targets the gap, not the items, and writes item versions
  in bounded batches; when items remain it writes a new gap version in `covered` with a progress
  counter, which queues the next batch.

### G11. Replacing a module in a running process

> **Amendment by the v3 design** (row "02 G5, G6, G11 and G12" of "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md)): Observe scheduled tag inventory and local confirmation, drain every entry point and separate the privileged verifier from live admission.

- **Need.** A release is installed and takes effect with no restart and no image rebuild.
- **Today.** A process loads its modules once, when it starts: it reads the active installations,
  verifies and loads them, composes the command registry and registers each module
  (`src/core/cli/runtimeStartup.ts:75-97`). The module registry refuses a second registration of a
  module id (`src/core/modules/moduleRegistry.ts:42-55`). Work definitions are admitted once, when the
  readiness cycle is built (`src/server/agentWorkReadinessCycle.ts:122-131`). The module code itself
  comes from a directory baked into the image (`docker/vector/Dockerfile:15`). Two things already point
  the right way: the loader makes the integrity part of the import URL so that "a changed release must
  not reuse a prior ESM namespace" (`src/core/modules/NodeModuleLoader.ts:16-19`), and a definition's
  release binding is named `resident-until-drained` (`src/core/agentWork/contracts.ts:12`).
- **Proposed, new.** A *runtime generation*: the module registry, the composed command registry and the
  admitted definitions as one immutable value that the server holds by reference. Installing a release
  builds the next generation beside the current one, and one step in the server's command queue
  (`src/server/main.ts:85-89`) replaces the reference. Leased work keeps the generation it started
  under. Module code comes from a module store, a host directory mounted read-only at a trusted root,
  not from the image.
- **Until it exists.** Installation is followed by a restart of the Vector process. That is automatic
  but is a short interruption, so "no downtime" is met only when G11 is done.

### G12. Privileged work that runs inside the server

> **Amendment by the v3 design** (row "02 G5, G6, G11 and G12" of "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md)): Observe scheduled tag inventory and local confirmation, drain every entry point and separate the privileged verifier from live admission.

- **Need.** `module.release-verify`, `-install`, `-confirm` and `-rollback` (not `-report`) run `admin` commands
  (`src/commands/module-install.command.ts:6`) against the live process, and the swap of G11 can only
  happen inside it.
- **Today.** The server has a control listener for `maintenance` and `admin` commands
  (`src/server/main.ts:139`; `src/server/httpServer.ts:104-110`). How a caller is authenticated there
  was not read (**Unverified**). The dispatch refactor's shell invocation runs a process on a worker.
- **Proposed.** A dispatch definition states the authority class its command needs, and only a worker
  registered with that authority (one, beside the server) may claim it. The command reaches the server
  through the control listener. A definition from a domain module may never state `admin`; only
  core-shipped definitions (G3) may.

### G13. Records of one namespace that concern another

- **Need.** `module-source` and `module-release` records live in the `default` namespace, because
  a process loads one release of a module for all namespaces
  (`src/core/modules/TrustedModuleRuntimeLoader.ts:33-45`). Gaps and items live in the namespace
  they were submitted to.
- **Today.** Relationships across namespaces are denied by the default policy
  (`src/core/relationships/crossNamespacePolicy.ts:36-44`).
- **Proposed.** No relationship. A gap names its release, and a release its gaps, by namespace and
  logical id in the payload; the target discovery handlers of `intake.gap-observe` and
  `module.source-observe` resolve them. This needs G4 (a definition active in several namespaces) and
  nothing else.

## Summary

| Gap | Generalization | In the dispatch refactor? |
| --- | --- | --- |
| G1 | Shell invocation and exit-code dispositions | Yes |
| G2 | Declarative definitions; `core.readiness.record` | Yes |
| G3 | Definitions shipped by the core module | No, new |
| G4 | Activation in every namespace | No, new |
| G5 | Module installation appends journal changes | No, new |
| G6 | Schedule event source | No, new |
| G7 | Required worker capabilities in a dispatch definition | No; the capability machinery exists |
| G8 | Built-in structured-completion runtime as `invoke.kind: agent` | The kind is named; the runtime is not |
| G9 | One mutation plan per stage command | A rule for intake |
| G10 | Batching inside `intake.resume` | No queue change |
| G11 | Runtime generations: replace a module in a running process; module store | No, new |
| G12 | Authority class required by a dispatch definition | No, new |
| G13 | References across namespaces by id in the payload | No queue change |
