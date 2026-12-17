# Human questions

> **The v3 design governs.** Where this document differs from the v3 design, [10-intake-and-hot-upgrade.md](10-intake-and-hot-upgrade.md) governs. The replacement decisions are in "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md). The text below is kept unchanged for its rationale.
>
> **Amendment by the v3 design** (row "04 and 06" of "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md)): Keep namespace-local evidence, one authorized request and a resumable hold. Distinguish reject, missing dispatcher, unreleased work and blocked installation.

Labels (**Exists**, **Proposed**, **Inferred**, **Unverified**) are defined in [README.md](README.md).

Intake asks a person only when deterministic work cannot decide: an ambiguous classification, a new
module, an unclear owner for an extension, a stalled request, a missing required link, an orphan. This
document compares the two places such a question could live and recommends one.

## Option A: sdlc's human-questions inbox

### What exists

| Fact | Source |
| --- | --- |
| The design: one file per question, `.docs/human-questions/HQ-####.json`, committed on the primary branch of a repository; asking never blocks; every answer has an executor from a closed list | `sdlc:.docs/human-questions-design.md` ("Principles", "The inbox") |
| The entry schema `human-question/v1`: `questionId`, `state` (`open`, `answered`, `resolved`, `withdrawn`), `title`, `text`, `options` (id, label, description, action), `allowOther`, `otherAction`, `recommendation`, `key`, `origin`, `blocks`, `answer`, `resolution`, `withdrawal` | `sdlc:schemas/human-question/v1/human-question.schema.json`; `sdlc:SKILL.md:276-313` |
| `origin.agent` is a closed list of sdlc agents (`sdlc-planner`, `sdlc-strategy-reviewer`, `sdlc-implementer`, `sdlc-reviewer`, `sdlc-scope-request-reviewer`, `sdlc-integrator`, `sdlc-steward`, `sdlc-claude-entry`) | the schema, `$defs/Origin/properties/agent` |
| `origin.stage` is a closed list of sdlc dispatch stages | the schema, `$defs/Origin/properties/stage` |
| `blocks` holds work-item ids; action kinds are sdlc operations (`continue`, `clear-flag`, `restart-planning`, `release-claim`, `unlock`, `merge-as-is`, `close`, `steward`, `user`) | `sdlc:SKILL.md:299-302`; `sdlc:.docs/human-questions-design.md` ("Action kinds and their executors") |
| Implemented commands: `sdlc question list` and `sdlc question show`, both read-only | `sdlc:src/cli/commands/question/` holds only `list.command.ts` and `show.command.ts`; `sdlc:SKILL.md:278-281` |
| Not implemented: `ask`, `answer`, `resolve`, `withdraw` ("a separate work item") | `sdlc:SKILL.md:279-281`. The work item is WI-0206, status `active`; the guard rules are WI-0312, `active`; routing answered questions in dispatch is WI-0311, `planned`; an operator polling script is WI-0200, `written` (output of `sdlc work-item list --json` on 2026-12-12) |
| Every inbox write is a commit on the primary branch, which today makes a running integration repeat its gates | `sdlc:.docs/human-questions-design.md` ("Limitations") |

### Fit for intake

| Need of an intake question | sdlc inbox |
| --- | --- |
| Asked by a Vector work definition | The schema rejects any `origin.agent` outside sdlc's agents |
| About an intake item or a vocabulary gap | `blocks` and `origin.workItemId` name sdlc work items |
| Answer resumes Vector state | Executors are sdlc's dispatcher, agents, integrator, steward or the user; none acts on Vector |
| Exists before any repository does (a new module) | The inbox is per repository |
| Item content may be private | The entry, with its text and evidence, is committed to Git history |
| Many small questions | Each question, answer and resolution is a commit on a primary branch |
| Can be asked today | The write commands do not exist yet |

It fits one kind of question well: one that sdlc itself raises while a module work item is planned,
implemented or reviewed. Those stay in the module repository's inbox, and intake does not copy them.

## Option B: a Vector-native question

### What exists

| Fact | Source |
| --- | --- |
| An AgentWork output may have the outcome kind `question` | `src/core/agentWork/contracts.ts:80` |
| A definition may declare a question route with `requiresHumanAuthority: true` and `resumePolicy: 'journal-reevaluate'`; its materializer must be the definition's own | `contracts.ts:84-90`; `src/core/agentWork/AgentWorkDefinitionAdmission.ts:111` |
| On a `question` outcome the attempt enters a wait on an opaque condition and the worker reports `waiting` | `src/core/agentWork/materialization.ts:127`, `:134-141`; `src/runner/StructuredAgentWorkerExecutor.ts:193` |
| Waits are generic: "Wait state is not SDLC clarification or notification state." Satisfying a wait releases the attempt and reactivates its queue entry | `src/core/storage/postgres/sql/045_workflow_waits.sql:1`; `src/core/workflow/WorkflowWaitRepository.ts:41-52` |
| The journal distinguishes a change caused by a `human-action` | `src/core/journal/GraphChangeJournal.ts:5` |
| There is no generic question record type, inbox or answer command in the core. The earlier SDLC module had its own (`clarification-request`, predicate `clarifies`), and its inbox design was SDLC policy | `modules/core/module-catalog.json` (no such type); `vector-module-sdlc/module-catalog.json`; `.docs/workflows/sdlc/phases/06/human-decision-inbox.md` |

So Vector has the mechanics for an attempt that waits for an answer, and no place where the question
itself lives.

### Design (Proposed)

A core record type `human-question`, `recordKind: 'internal'`, whose payload copies the field layout of
sdlc's `human-question/v1` so that one operator tool can render both:

```jsonc
{
  "state": "open",                       // open | answered | resolved | withdrawn
  "title": "Is this note a habit observation or a new habit?",
  "text": "…",                           // Markdown; names the item and quotes only what the namespace permits
  "options": [
    { "id": "A", "label": "habit-observation", "action": { "kind": "classify-as", "logicalType": "habit-observation" } },
    { "id": "B", "label": "habit",             "action": { "kind": "classify-as", "logicalType": "habit" } },
    { "id": "C", "label": "Not data; reject",  "action": { "kind": "reject" } }
  ],
  "allowOther": true, "otherAction": { "kind": "hint" },
  "recommendation": { "optionId": "A", "reason": "…" },
  "key": "intake:classify:<item logical id>",
  "origin": { "definitionId": "intake.decide", "priority": "medium", "askedAt": "…" },
  "blocks": [ { "namespace": "…", "logicalId": "…" } ],     // records, not work items
  "answer": null, "resolution": null, "withdrawal": null
}
```

Differences from sdlc's entry, each deliberate: `origin` names a work definition instead of an agent and
stage; `blocks` holds record references; action kinds are intake's own closed list.

| Action kind | Carried out by `intake.question-apply` as |
| --- | --- |
| `classify-as` (`logicalType`) | Item to `classified` with that type as method `declared` |
| `hint` (free text) | Item to `normalized` with the text added to `hints` |
| `reject` | Item to `rejected` |
| `route-gap` (`action`, `moduleId`) | Gap to `planned` with that route, or to `new-module-approved` for a new module |
| `dismiss-gap` (`itemsTo`: `reject` or `keep-held`) | Gap to `dismissed`; its items as stated |
| `link-to` (`logicalId`, `predicate`) | Create that edge for the item's record |
| `no-link` | Mark the orphan or required-link finding as accepted |
| `approve-plan` | Release to `plan-approved` with a compatibility plan whose `approvedBy` is the answer's author ([09-module-release-loop.md](09-module-release-loop.md), section 3.5) |
| `reject-release` | Release to `rejected`, so that `module.release-report` files a request in the module repository |
| `keep-release` | A release in `suspect` (its rollback was refused) stays installed and becomes `active` |
| `user` | Nothing; the person does the step and resolves the question |

Commands: `vector question list`, `show`, `answer`, `withdraw`. `answer` and `withdraw` each write one
new version of the question and nothing else. `resolve` is not a command: `intake.question-apply` writes
the `resolved` version when it has carried the answer out.

### How the queue carries a question

All of it is work queue work ([02-work-queue-definitions.md](02-work-queue-definitions.md)):

1. **Asking.** A deterministic definition (`intake.decide`, `intake.gap-plan`'s materializer,
   `intake.gap-observe`, `intake.link-apply`, and in the release loop `module.source-observe`,
   `module.compat-plan`'s materializer, `module.release-rollback`, `module.release-report`) creates the question in the same mutation plan that moves
   its target to `awaiting-answer`. A question with a `key` that is already `open` or `answered` is not
   created again; the plan links the item to the existing one (the rule sdlc's design uses for `key`).
2. **Waiting.** The item or gap is a version in `awaiting-answer`. No readiness accepts that state, so
   nothing is queued and no attempt is held.
3. **Answering.** `vector question answer` writes the `answered` version. That is a
   `record-version-created` change with causation `human-action`.
4. **Applying.** `intake.question-apply` triggers on `human-question`, is ready for state `answered`,
   carries out the action in one mutation plan (the blocked record's next version and the question's
   `resolved` version together), and completes.

This uses no wait. The existing wait path (the `question` outcome of an agentic definition) remains
available to modules; intake does not use it for the reasons in
[02-work-queue-definitions.md](02-work-queue-definitions.md): the model should not be the one that
decides to ask, and a second holding mechanism adds a state to reconcile.

Non-blocking questions (an orphan, a first-of-type confirmation) have an empty `blocks` and leave their
item in its terminal state.

## Recommendation

**Use a Vector-native `human-question` record for every question intake raises. Leave sdlc's inbox to
sdlc.** The reasons, in order of weight:

1. sdlc's schema cannot represent an intake question without changing three closed lists and the meaning
   of `blocks`, and its write commands are not built.
2. An intake answer must change Vector records. Only work inside Vector can carry it out atomically.
3. Intake content can be private, and a Git history is the wrong place for it.
4. A question about a new module has no repository to live in.
5. The cost in Vector is one record type, four commands and one definition, all on machinery the rest of
   intake already needs.

What is kept in common: the field layout and the four states, the `key` rule, the principle that asking
never blocks other work, and the principle that every answer names who carries it out. An operator view
over both (`sdlc question list --json` for each bound repository, `vector question list --json` for
Vector) is then a small script. WI-0200 in sdlc already asks for a polling script for the sdlc side;
extending it to read Vector's list is a request to file there, not something this plan decides.

### What would change the recommendation

If sdlc generalized its inbox so that an entry could name an external asker, block arbitrary references
and declare an external executor, and if the owner accepted question text in Git history, the sdlc inbox
of the Vector repository could carry gap-routing questions (the ones about modules, which hold no item
content). Classification questions would still stay in Vector for the privacy and atomicity reasons.
