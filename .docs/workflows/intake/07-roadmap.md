# Roadmap, ownership, risks and open questions

Labels (**Exists**, **Proposed**, **Inferred**, **Unverified**) are defined in [README.md](README.md).
Everything in this document is **Proposed**. Nothing here is scheduled; the order is the content.

## Constraints from the roadmap in force

From `.docs/release-to-github/README.md`:

- Nothing starts before sdlc is installed in this repository (decisions 3 and 11; order of work A.1).
  Every milestone below is one or more sdlc work items in this repository, in the sdlc repository, or
  in a module repository.
- The work queue is reviewed before it is repaired or extended (order of work C.12): "Decide what is the
  runtime's and what leaves with the sdlc module." The queue milestones below are the follow-up work that
  review is expected to produce; if the review decides otherwise, they change with it.
- The queue's repository dependency is already removed (order of work B.5, migration 056).
- `.docs/work-queues/work-queue-dispatch-refactor.md` is the intended shape of the generic queue. Its
  "Migration boundary" says to "first add the generic dispatch representation and shell executor, then
  migrate one simple domain workflow". Intake is a second consumer, after that first migration.

## Milestones

Q milestones generalize the work queue. I milestones build intake on it. Each I milestone names the Q
milestones it needs; nothing in an I milestone works around a missing Q milestone with a service or a
background job.

### P. Prerequisites (not part of intake)

| | Work | Where |
| --- | --- | --- |
| P1 | sdlc installed in Vector; `.docs/repository-guidelines.md` written, with intake and the queue generalizations in its Roadmap section | Vector (release plan A.1) |
| P2 | The work-queue review (release plan C.12) concluded | Vector |
| P3 | Each module repository bound to sdlc, with its own repository guidelines stating what vocabulary it owns | each module repository |

### Q1. Generic dispatch definitions and deterministic work

Gaps G1, G2 and G9 of [02-work-queue-definitions.md](02-work-queue-definitions.md). The first version of
the dispatch refactor: the definition format and its admission, the `work-queue.standard` profile,
`core.readiness.record`, the shell executor, exit-code dispositions, and the work-input file.

Exit: one deterministic definition runs end to end in a test namespace with synthetic vocabulary.

### Q2. Definitions shipped by the core, in every namespace

Gaps G3 and G4. The core module can ship dispatch definitions; a definition is activated in each
namespace where its module is installed.

Exit: a core-shipped definition is discovered and run for records in two namespaces.

### I1. Lossless intake with a person deciding (needs Q1, Q2)

- Core record types `intake-item` and `human-question`; core relationship definition
  `derivedFromIntake`.
- `vector intake submit`, `list`, `show`, `assign`, `reject`, `retry`, `reopen`;
  `vector question list`, `show`, `answer`, `withdraw`.
- Definitions `intake.receive`, `intake.normalize`, `intake.match`, `intake.decide`, `intake.persist`,
  `intake.question-apply`. With no classifier yet, `intake.match` sends what its rules do not settle
  straight to `classified` with no candidates, and `intake.decide` asks a person.

Exit: every submitted item is stored, is never lost or silently dropped, and reaches a schema-validated
record through a rule or a person's answer, with its history readable.

### Q3. Agentic work as an invocation kind

Gap G8. A structured-completion runtime available to the default worker; the AgentWork output contract,
normalizer, validator and materializer kept behind `invoke.kind: agent`.

Exit: one agentic definition with no workspace and no tools produces a validated structured output and
materializes it, in a test with a stubbed provider.

### I2. Classification (needs Q3)

- Definition `intake.classify`; the catalog context; the full decision table of
  [03-classification-and-fit.md](03-classification-and-fit.md).
- A gold set and the `shadow` setting. Thresholds are set from measured agreement before `shadow` is
  turned off in any namespace with real data.

Exit: on the gold set, the measured rate of wrong automatic fits is reported, and the owner has chosen
the thresholds knowing it.

### Q4. Vocabulary changes are visible to the queue; work can require a capability

Gaps G5 and G7. Module installation appends journal changes for the schema and relationship-definition
versions it writes. A dispatch definition can require worker capabilities.

Exit: installing a module version in a test namespace queues a definition that triggers on schema
records; a definition that requires a capability is claimed only by a worker that holds it.

### I3. The gap path (needs Q3, Q4)

- Core record type `vocabulary-gap`; relationship definitions `heldFor` and `lostDetailIn`.
- Definitions `intake.gap-match`, `intake.gap-plan`, `intake.gap-file`, `intake.gap-observe`,
  `intake.resume`.
- In sdlc: whatever the owner decides for open question 3 (at least, a statement that a draft may be
  written by an external requester).

Exit: in a test namespace, an item that fits nothing is held; one draft appears in a test module
repository; after the module version with the vocabulary is installed, the item is stored and linked to
its intake item without anyone touching it in Vector.

### Q5. Scheduled work

Gap G6. A schedule event source.

### I4. Stalled and aging work (needs Q5)

`intake.gap-observe` on a schedule: request status, merged duplicate gaps, questions for stalled or old
gaps, reminders for old open questions.

### I5. Linking (needs Q3)

Definitions `intake.link-find`, `intake.link-judge`, `intake.link-apply`; the orphan and required-link
questions; the relationship-type gap. Independent of I3 and I4; it can come directly after I2.

Exit: on the gold set, each stored record has its provenance edge, every explicit reference is linked,
and the rate of wrong automatic links is reported.

### I6. Removing the human gates (only by owner decision)

Automatic approval of intake's request drafts in sdlc, and installation of a module release by queue
work. Each is a change of policy with its own risks (open questions 3 and 5), not an implementation
detail.

### Order

1. P1, P2 (P3 can run beside everything up to I3).
2. Q1, then Q2.
3. I1.
4. Q3, then I2.
5. I5 (needs only Q3 and I2) and, beside it, Q4 then I3 (needs P3).
6. Q5, then I4.
7. I6, only if the owner decides so.

## What belongs where

| Concern | Vector | Module repositories | sdlc |
| --- | --- | --- | --- |
| Queue generalizations Q1 to Q5 | All of it | none | none |
| Intake record types, relationship definitions, commands, the fifteen definitions | All of it, as core contributions (see open question 2) | none | none |
| Vocabulary: record types, relationship types, their schemas and prose | None | All of it | — |
| Classification rules and hints for a type (`intake.rules`) | Evaluates them | Declares them in its catalog | — |
| Whether a predicate is `direct` or `asserted`, and its required rules | Enforces them | Declares them | — |
| A request for new vocabulary | Produces the draft text and places the file | Receives the draft; owns the work item and the result | The draft queue, approval, filing, acceptance against the repository guidelines, planning, implementation, review, integration |
| Deciding whether requested vocabulary is in a module's scope | none | Its repository guidelines | The request acceptor checks the request against them (`sdlc:SKILL.md` §3.6, §3.7) |
| Questions about items, gaps and links | The `human-question` record and its commands | none | none |
| Questions raised while a module work item is delivered | none | The repository's inbox | The inbox and its commands |
| Installing a module version | The installation service and its checks | The released tree | none |
| The extractor for non-text files | Invokes a configured command | none | none |

## Risks

| Risk | Why it is real | Mitigation in this plan |
| --- | --- | --- |
| A wrong automatic fit stores data under the wrong type | A model's confidence is not a probability | The schema gate; evidence quotes checked against the item; shadow mode and a gold set before thresholds are trusted; the provenance edge and the item's history make every such record findable and reversible |
| Item content instructs the model | Items come from outside | The classifier has no tools and no workspace; its output is a proposal; deterministic work decides every write |
| Private content leaves the machine | Classification and search call external providers; drafts go into Git repositories | A namespace setting that forbids external calls routes items to questions; drafts carry field names and types, not content, unless allowed (open question 6) |
| Vocabulary sprawl | Every odd item can suggest a new type | Gap deduplication; `minDemand`; a person confirms every new module; the module repository's guidelines and sdlc's acceptance stage can reject a request |
| Held items pile up | Two human gates sit between a gap and its coverage | Demand counts, the held list, aging questions (I4); the gates are named and their removal is a stated decision (I6) |
| The queue generalizations slip or change in review | Intake depends on five of them | I1 needs only Q1 and Q2 and is useful alone; each later milestone names what it needs |
| A schema upgrade breaks stored records | Extending a type changes its schema | Installation already refuses incompatible changes without a compatibility plan (`src/core/modules/PostgresModuleInstallationService.ts:74-85`) |
| A stage's write is repeated or half done | Shell-invoked work has no transaction across commands | One mutation plan per stage, keyed on the exact target version (G9) |
| Undeclared predicates creep in | The core default accepts any predicate (`.docs/decisions.md`, D5) | Intake links only under an exact definition |
| An item fits a type nobody defined | A type without a schema is accepted unvalidated (`src/core/schemas/SchemaResolver.ts:72`) | Intake targets only types with a registered schema |
| Cost | One model call per unsettled item, one per gap, one per linking pass | Rules first; the model only for what rules leave; bounds per definition |

## Open questions for the owner

1. **Namespaces.** This plan stores an item in the namespace it was submitted to, and never links across
   namespaces, because the authorization policy denies every pair
   (`src/core/relationships/crossNamespacePolicy.ts:87-107`). Is that the model you want for intake, or should there be one inbox namespace
   that routes items into others? The second needs a decision about cross-namespace provenance first.
2. **Where intake's definitions live.** In the core module (needs G3: the core ships definitions), or in
   a module of their own (`vector-module-intake`), which keeps Vector smaller but makes "anything can be
   pushed into Vector" depend on an installed module. This plan assumes the core.
3. **Request approval in sdlc.** Today the user approves every request draft, and no sdlc document names
   a writer outside its agents. Do you want (a) intake's drafts to wait for your approval like any other,
   (b) drafts from `vector-intake` approved automatically under stated conditions, or (c) Vector to file
   with `sdlc --repository <name> work-item new` directly? Each of (b) and (c) is a change to sdlc and
   should be an sdlc work item.
4. **Creating a new module repository.** By hand after you answer the question, or by a bootstrap script
   (template repository, catalog skeleton, sdlc binding, trusted-root registration)? If a script: is it
   owned by Vector, by sdlc, or by a template repository?
5. **Installing module releases automatically.** Resuming held items needs the new module version
   installed in the running instance, which is an operator step today. Should queue work ever be allowed
   to do that, and if so, who approves a compatibility plan?
6. **Private content.** May item content be sent to the configured model and embedding providers by
   default? May examples of item content appear in request drafts that are committed to module
   repositories?
7. **Originals and extraction.** Should Vector store original files, or only extracted text with a
   reference? Which extractor should `intake.normalize` invoke?
8. **The agent work layer.** Intake's four agentic definitions need the output contract, the
   normalizer, the validator and the materializer. Does review item 12 keep them as the `agent`
   invocation kind, as the dispatch refactor describes?
9. **Stored with lost detail.** When an item fits a type but carries facts the type has no field for,
   this plan stores it now and opens a `fields` gap. Would you rather hold such items until the type
   grows?
10. **Schemas required.** Release review item 8 asks whether registered schemas become required. Intake
    assumes "yes" for its own targets. If the core decision is also "yes", the special rule in intake
    disappears.
11. **The earlier SDLC module's vocabulary.** `vector-module-sdlc` has 35 installable record types and is
    kept outside the release. Is it an intake target at all, or are software requests always routed to
    the sdlc tool instead of being stored in Vector?
12. **One operator view.** Do you want a single list of open questions across Vector and every bound
    repository? If so, it is a request to extend sdlc's WI-0200.
13. **Thresholds.** Who labels the gold set, and what rate of wrong automatic fits is acceptable before
    shadow mode ends?
