# Intake: plan

Status on 2026-12-12: a plan. Nothing in it is implemented. It was written from a read of the
repositories at these commits, and every statement about existing code cites a file:

| Repository | Commit read | Prefix used in citations |
| --- | --- | --- |
| Vector (this repository) | `a0a7dd5` on `master` | paths relative to this repository |
| sdlc (`~/src/github/sdlc`) | `493fa567` on `master` | `sdlc:` |
| `vector-module-habits` | `0afae03` | `habits:` |

Labels used in every document of this directory:

- **Exists**: the code or document is there today; a path follows, with line numbers where they help.
- **Proposed**: this plan adds it. No proposed name exists in the code.
- **Inferred**: a conclusion drawn from what was read, not a statement found in the source.
- **Unverified**: not checked. Do not rely on it.

No test, migration, instance command or container was run for this plan. Only files were read.

## Goal

Anything can be pushed into Vector: a request, a file, a piece of text. Vector decides which installed
module vocabulary the item belongs to, stores it there, and connects it to the rest of the graph. When no
installed vocabulary fits, the item is held, the missing vocabulary is requested from a module repository
through sdlc, and the item continues when a module version that covers it is installed. A human is asked
only when the system cannot decide.

## The rule the design follows

Work queue definitions are responsible for all automated work in Vector, deterministic and agentic.
Intake therefore has no service, supervisor or background job of its own. Every stage is one work queue
definition. A stage reads one exact version of a record, does its work, and writes a new version whose
state selects the next definition. The queue's journal, readiness, leases and attempt records carry the
item from stage to stage.

## The flow

```text
vector intake submit            (a record write; it produces the first journal event)
        │
        v
 intake.receive ─> intake.normalize ─> intake.match ─> intake.classify ─> intake.decide
 deterministic     deterministic       deterministic   agentic            deterministic
                                                                              │
     ┌───────────────────────────┬───────────────────────────────┬───────────┴────────┐
     │ fit                       │ ambiguous                     │ no vocabulary fits │ not data
     v                           v                               v                    v
 intake.persist            human-question record           intake.gap-match        rejected
 deterministic             (answer ─> intake.question-apply   agentic
     │                      ─> back to intake.decide)           │
     v                                                          v
 intake.link-find ─> intake.link-judge ─> intake.link-apply   intake.gap-plan ─> intake.gap-file
 deterministic       agentic              deterministic       agentic            deterministic
     │                                                                               │
     v                                                             sdlc request draft in a module
  linked                                                           repository; module version
                                                                   installed in Vector
                                                                                     │
                                                                                     v
                                                       intake.gap-observe ─> intake.resume
                                                       deterministic         deterministic
                                                       (held items return to intake.match)
```

## The recommended design in one page

1. **Every stage is a work queue definition.** Fifteen definitions, eleven deterministic and four agentic,
   listed in [02-work-queue-definitions.md](02-work-queue-definitions.md) with how the existing machinery
   (admission, journal discovery, readiness, the queue, leases, attempt dispositions, materialization)
   handles each.
2. **The queue must be generalized first.** Today only agentic work can be defined: a definition needs
   a prompt, a system prompt and a model selection (`src/core/agentWork/AgentWorkDefinitionAdmission.ts:88`,
   `:104-106`). The generalizations intake needs are named in the same document and sequenced in
   [07-roadmap.md](07-roadmap.md). Most are already described in
   `.docs/work-queues/work-queue-dispatch-refactor.md`; four are new.
3. **The item is a record, and its state is in its payload.** Three record types are added to the core
   catalog (all **Proposed**): `intake-item`, `vocabulary-gap`, `human-question`. Each state change is a
   new immutable version, which is also the audit trail. See
   [01-pipeline-and-states.md](01-pipeline-and-states.md).
4. **Holding is a state, not a lease.** A held item is a version in state `held`. No definition's
   readiness accepts that state, so nothing is queued and nothing waits in a worker. Resuming is a new
   version written by `intake.resume`.
5. **Agents propose; deterministic work decides.** The classifier returns candidates and an extracted
   payload. `intake.decide` persists nothing unless the payload validates against the registered schema
   of the chosen type. A type without a registered schema is never an intake target: today such a record
   is accepted unvalidated (`src/core/schemas/SchemaResolver.ts:72`), and intake must not use that path.
   Embeddings shortlist candidates once the catalog is too large to give the model whole; they never
   decide. See [03-classification-and-fit.md](03-classification-and-fit.md).
6. **A gap is a record, and one gap serves many items.** Similar gaps are merged before anything is
   requested. The gap becomes one sdlc request draft in the module repository that should own the
   vocabulary; for a new module the owner is asked first. See
   [04-vocabulary-gap.md](04-vocabulary-gap.md).
7. **Held items resume on module installation, not on sdlc completion.** Installation must produce a
   journal event, which it does not today; that is one of the queue generalizations. sdlc statuses are
   read only to show progress and to catch a rejected or abandoned request.
8. **Linking uses only declared relationship definitions.** A provenance edge always; edges required by
   a definition next; then candidates found by search and judged by a model, created directly only above
   a threshold and otherwise stored as the existing `semantic-link-proposal`. Cross-namespace links are
   never created automatically: the default policy denies every pair. See [05-linking.md](05-linking.md).
9. **Human questions for intake are Vector records.** sdlc's inbox is per repository, committed to Git,
   closed to sdlc's own agents and stages, and its write commands are not implemented yet. The Vector
   question record copies the field layout of sdlc's `human-question/v1` so one operator view can show
   both. An answer is a new version of the question, which the queue discovers like any other change.
   See [06-human-questions.md](06-human-questions.md).
10. **Two human gates remain today and are named, not hidden**: the approval of each sdlc request draft,
    and the installation of a module release into the running instance.

## Index

| File | Content |
| --- | --- |
| [01-pipeline-and-states.md](01-pipeline-and-states.md) | Stages, the `intake-item` record, the state machine, idempotency |
| [02-work-queue-definitions.md](02-work-queue-definitions.md) | Each stage as a work queue definition; what the queue does today; the generalizations required |
| [03-classification-and-fit.md](03-classification-and-fit.md) | Options compared, the recommended cascade, the fit decision, thresholds, when a human is asked |
| [04-vocabulary-gap.md](04-vocabulary-gap.md) | The gap record, deduplication, new module or extension, the sdlc request, waiting and resuming |
| [05-linking.md](05-linking.md) | Provenance, required edges, candidate discovery, direct edge or proposal, cross-namespace |
| [06-human-questions.md](06-human-questions.md) | sdlc's inbox and a Vector-native one compared; the recommendation |
| [07-roadmap.md](07-roadmap.md) | Milestones with the queue generalizations first, what belongs where, risks, open questions |
| [08-evidence.md](08-evidence.md) | The facts this plan rests on, each with its source, and what was not verified |

## Alignment with the release plan

`.docs/release-to-github/README.md` is the roadmap in force. Four of its points bound this plan:

- "Nothing is done before the sdlc installer series is complete" (decision 11, line 23), and the work is
  done as sdlc work items (decision 3, line 15). Intake is therefore delivered as sdlc work items in this
  repository, after sdlc is installed here. It is not installed today: this repository has no
  `.sdlc/binding.json` and no `.docs/work-items/`.
- "Work queues do not depend on repositories" (decision 6, line 18). This is done: migration
  `056_workflow_queue_without_repository_scope.sql` removed the repository and branch columns. Intake
  relies on it, because an intake item belongs to no repository.
- Review item 12 (line 79) decides what of "the agent work layer built for the sdlc module" stays in the
  runtime. `.docs/work-queues/work-queue-dispatch-refactor.md` describes the intended shape: a generic
  dispatch definition with the AgentWork path kept as one invocation kind. This plan adopts that shape
  and adds to it only where intake needs more.
- "No domain modules in this repository" (line 60). Intake adds no domain vocabulary to Vector. Its
  three record types describe intake itself, as `module-installation` and `relationship-assertion`
  describe the runtime (`modules/core/module-catalog.json`).
