# Roadmap, ownership, risks and open questions

> **The v3 design governs.** Where this document differs from the v3 design, [10-intake-and-hot-upgrade.md](10-intake-and-hot-upgrade.md) governs. The replacement decisions are in "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md). The text below is kept unchanged for its rationale.
>
> **Amendment by the v3 design** (row "07 and 09" of "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md)): Primary branch is configured. sdlc owns tags. Promote after private confirmation. Repeated installations have separate attempts. Restart is a recovery path.
>
> The amendment of row "Overview and 07 prerequisites" stands under "P. Prerequisites" below.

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

> **Amendment by the v3 design** (row "Overview and 07 prerequisites" of "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md)): Vector already has a binding. Verify host health and reconcile repository guidelines.

| | Work | Where |
| --- | --- | --- |
| P1 | sdlc installed in Vector; `.docs/repository-guidelines.md` written, with intake and the queue generalizations in its Roadmap section | Vector (release plan A.1) |
| P2 | The work-queue review (release plan C.12) concluded | Vector |
| P3 | Each module repository bound to sdlc, with repository guidelines stating what vocabulary it owns and `acceptance: "on"` in its committed `.sdlc/config.json` | each module repository |
| P4 | sdlc states that a registered external requester may file with `work-item new` in a repository that has acceptance on ([09-module-release-loop.md](09-module-release-loop.md), section 1) | sdlc |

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

### Q4. Host work, scheduled work, vocabulary changes visible to the queue

Gaps G5, G6 and G7. Module installation appends journal changes for the schema and
relationship-definition versions it writes. A dispatch definition can require worker capabilities. A
schedule event source starts work that no record change announces.

Exit: installing a module version in a test namespace queues a definition that triggers on schema
records; a definition that requires a capability is claimed only by a worker that holds it; a scheduled
definition runs at its interval.

### I3. Gaps become requests (needs Q3, Q4, P3, P4)

- Core record types `vocabulary-gap` and `module-source`; relationship definitions `heldFor` and
  `lostDetailIn`.
- Definitions `intake.gap-match`, `intake.gap-plan`, `intake.gap-file`.
- `vector module source list`, `show`, `pause`, `resume`, and a bootstrap that creates the
  `module-source` records of the modules already installed.

Exit: in a test namespace, an item that fits nothing is held, and exactly one request is committed in a
test module repository without anyone approving it; repeating the attempt files nothing more.

### R1. Vector learns of releases (needs Q4, I3)

- Core record type `module-release`.
- Definition `module.source-observe`, on a schedule and on the wake-up command
  `vector module source observe`; `vector module release list`, `show`.
- The observer also records each request's status on its gap and raises the question for a rejected,
  withdrawn or abandoned request.

Exit: after a work item is merged in the test module repository, a `module-release` record in `detected`
names the commit and the work item within one schedule interval, with no call from the repository; a
merge that changes no module file creates no release.

### R2. Fetch and verify (needs R1)

- The module store and its mount (a one-time change of `compose.yaml` and one restart).
- Definitions `module.release-fetch`, `module.release-verify`, `module.release-report`.
- The record-backed candidate resolver; the scratch-namespace and real-namespace checks in rolled-back
  transactions; the optional `examples` list per catalog entry.

Exit: a good release reaches `verified` and nothing in the database has changed; a release with a
broken schema, a reused version or an incompatible change reaches `rejected` or `incompatible`, and a
rejected one produces one request in the test module repository.

### R3. Install, confirm, roll back, resume (needs R2, Q2)

- Gap G12: a definition can require an authority class; core-shipped definitions only.
- Definitions `module.release-install`, `module.release-confirm`, `module.release-rollback`;
  `installAll` across namespaces in one transaction.
- Definitions `intake.gap-observe` and `intake.resume`.
- Activation by an automatic restart of the Vector process. This is the one milestone that interrupts
  service, for the length of a restart.

Exit: the closed loop, in a test instance, with no person acting in Vector: an item that fits nothing is
held; a request is filed; the test module repository's work item is merged; the release is detected,
fetched, verified, installed and confirmed; the item is stored under the new type and linked to its
intake item. And: a release whose confirmation is made to fail is rolled back, and the held item stays
held.

### R4. No downtime (needs R3)

Gap G11: runtime generations. The module registry, the command registry and the admitted definitions
are replaced as one step in a running process; leased work finishes under the release it started with.

Exit: a release is activated while a long-running command and a leased attempt are in progress; both
finish; no request to the server fails; the process id is unchanged.

### R5. Incompatible releases and new modules (needs R3)

- Definition `module.compat-plan` and the compatibility-plan question; `plan-approved` installation.
- Definition `module.source-create`, the module template, and the `newModule` setting.

Exit: an incompatible release is sent back to its repository once, and after the repository states that
compatibility is impossible, one question is raised and its answer installs the release with the
answer's author as `approvedBy`. A gap routed to a new module produces a bound repository with one
request in it and a `module-source` record, with no file of the instance edited.

### I4. Stalled and aging work (needs R1)

On the schedule: merged duplicate gaps, questions for stalled or old gaps, reminders for old open
questions, removal of old store directories.

### I5. Linking (needs Q3)

Definitions `intake.link-find`, `intake.link-judge`, `intake.link-apply`; the orphan and required-link
questions; the relationship-type gap. Independent of I3 and the R milestones; it can come directly after
I2.

Exit: on the gold set, each stored record has its provenance edge, every explicit reference is linked,
and the rate of wrong automatic links is reported.

### Order

1. P1, P2 (P3 and P4 can run beside everything up to I3).
2. Q1, then Q2.
3. I1.
4. Q3, then I2.
5. I5 (needs only Q3 and I2) and, beside it, Q4, then I3.
6. R1, R2, R3: the closed loop, with a restart at activation.
7. R4 (no downtime) and R5 (incompatible releases, new modules), in either order; I4.

## What belongs where

| Concern | Vector | Module repositories | sdlc |
| --- | --- | --- | --- |
| Queue generalizations G1 to G13 | All of it | none | none |
| Record types, relationship definitions, commands, the twenty-four definitions | All of it, as core contributions (see open question 2) | none | none |
| Vocabulary: record types, relationship types, their schemas and prose | None | All of it | none |
| Classification rules and hints for a type (`intake.rules`) | Evaluates them | Declares them in its catalog | none |
| Whether a predicate is `direct` or `asserted`, and its required rules | Enforces them | Declares them | none |
| A request for new vocabulary | Writes the request and files it with `sdlc work-item new --file` | Owns the work item and the result | The command, the acceptance stage against the repository guidelines, planning, implementation, review, integration |
| Deciding whether requested vocabulary is in a module's scope | none | Its repository guidelines | The request acceptor checks the request against them (`sdlc:SKILL.md` §3.6, §3.7) |
| The release contract: version raised, backward compatible, catalog check passes | States it in every request; checks it in `module.release-verify` | Meets it | Its gates and review |
| Learning that work is complete | Reads the repository on a schedule | Optionally one hook line that wakes Vector | none |
| Fetching, verifying, installing, confirming, rolling back a release | All of it | The committed tree | none |
| Questions about items, gaps, links, compatibility plans | The `human-question` record and its commands | none | none |
| Questions raised while a module work item is delivered | none | The repository's inbox | The inbox and its commands |
| Keeping an sdlc session running in a module repository | none (open question 3) | none | `scripts/launch.mjs` |
| The extractor for non-text files | Invokes a configured command | none | none |

## Risks

| Risk | Why it is real | Mitigation in this plan |
| --- | --- | --- |
| A wrong automatic fit stores data under the wrong type | A model's confidence is not a probability | The schema gate; evidence quotes checked against the item; shadow mode and a gold set before thresholds are trusted; the provenance edge and the item's history make every such record findable and reversible |
| Item content instructs the model | Items come from outside | The classifier has no tools and no workspace; its output is a proposal; deterministic work decides every write |
| Private content leaves the machine | Classification and search call external providers; drafts go into Git repositories | A namespace setting that forbids external calls routes items to questions; drafts carry field names and types, not content, unless allowed (open question 6) |
| Vocabulary sprawl | Every odd item can suggest a new type, and no person approves a request any more | Gap deduplication; `minDemand`; the module repository's guidelines and sdlc's acceptance stage reject a request that is out of scope; a new module asks by default |
| Code written by agents runs in the runtime without a person reading it | Requests are filed, implemented, merged and installed automatically; a module is executable code with database access | sdlc's review and gates in the module repository; the trust verifier with required integrity; installation only from a commit of a registered `module-source`; verification in rolled-back transactions; confirmation and rollback; `vector module source pause` stops one module. This is a residual risk the automation decision accepts, not one the plan removes |
| Item content steers a module change | A request quotes what items needed; an item could be written to obtain a malicious schema or command | Requests carry field names and types, not content, by default; the request asks for vocabulary only; a module release that adds commands or work definitions, not only vocabulary, is `incompatible` for the automatic path and asks a person (**Proposed** rule in `module.release-verify`) |
| A bad release breaks a live namespace | Installation changes schemas that stored records depend on | Compatibility checks before installation; confirmation after; rollback; held items resume only after `active` |
| A rollback cannot be completed | The previous release's schema may refuse records written since | Confirmation follows installation immediately and nothing resumes in between; a refused rollback stops and asks |
| A release loop that never converges | A rejected release files a request, whose result is rejected again | `maxReports` per module, then a question |
| Held items pile up | A module repository with no running sdlc session completes nothing | Demand counts, the held list, aging questions (I4); open question 3 |
| The swap of a module in a running process is hard to get right | Registries and admitted definitions are built once today (G11) | R3 delivers the loop with a restart first; R4 is separate and has its own exit test |
| The queue generalizations slip or change in review | Intake and the release loop depend on thirteen named gaps | I1 needs only Q1 and Q2 and is useful alone; each later milestone names what it needs |
| A schema upgrade breaks stored records | Extending a type changes its schema | Installation already refuses incompatible changes without a compatibility plan (`src/core/modules/PostgresModuleInstallationService.ts:74-85`) |
| A stage's write is repeated or half done | Shell-invoked work has no transaction across commands | One mutation plan per stage, keyed on the exact target version (G9) |
| Undeclared predicates creep in | The core default accepts any predicate (`.docs/decisions.md`, D5) | Intake links only under an exact definition |
| An item fits a type nobody defined | A type without a schema is accepted unvalidated (`src/core/schemas/SchemaResolver.ts:72`) | Intake targets only types with a registered schema |
| Cost | One model call per unsettled item, one per gap, one per linking pass | Rules first; the model only for what rules leave; bounds per definition |

## Open questions for the owner

Decided on 2026-12-13 and no longer a question: module installation and upgrade are automated
([09-module-release-loop.md](09-module-release-loop.md)). Questions 3, 4 and 5 are restated for that
decision; 14 to 18 are new.

1. **Namespaces.** This plan stores an item in the namespace it was submitted to, and never links across
   namespaces, because the authorization policy denies every pair
   (`src/core/relationships/crossNamespacePolicy.ts:87-107`). Is that the model you want for intake, or should there be one inbox namespace
   that routes items into others? The second needs a decision about cross-namespace provenance first.
2. **Where intake's definitions live.** In the core module (needs G3: the core ships definitions), or in
   a module of their own (`vector-module-intake`), which keeps Vector smaller but makes "anything can be
   pushed into Vector" depend on an installed module. This plan assumes the core.
3. **Who keeps the module repositories working.** A filed request is worked on only while an sdlc
   dispatcher session runs in that repository (`sdlc:scripts/launch.mjs` starts one). Should Vector
   start a session when it files a request (more queue work on the host worker, and unattended Claude
   Code sessions), or do you keep sessions running yourself? Whether `launch.mjs` can run unattended was
   not checked.
4. **Creating a new module repository.** The plan can create one from a template without asking
   (`newModule: auto`) or after one question (`ask`, the default in this plan). Which do you want? And
   where does the template live: in Vector, in sdlc, or in a repository of its own?
5. **Filing without approval.** This plan files requests with `sdlc work-item new --file` and relies on
   the acceptance stage. sdlc's document says "the user approves each request before the request filer
   files it" (`sdlc:SKILL.md:407`). Confirm that Vector's requests are exempt, or choose the alternative
   (automatic approval of drafts inside sdlc's draft queue), which keeps one path for all requests but
   needs four changes in sdlc and a running session to file anything.
6. **Private content.** May item content be sent to the configured model and embedding providers by
   default? May examples of item content appear in requests that are committed to module
   repositories?
7. **Originals and extraction.** Should Vector store original files, or only extracted text with a
   reference? Which extractor should `intake.normalize` invoke?
8. **The agent work layer.** The five agentic definitions need the output contract, the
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
14. **What marks a release.** The module repositories have no tags and no remotes, and sdlc's integrator
    never tags. This plan treats a commit on the primary branch whose module tree changed as a release,
    and requires the version in `index.mjs` to be raised. Do you want tags instead (then something must
    create them), and should a release wait for a remote push?
15. **Releases that add code, not only vocabulary.** A module can contribute commands, validators and
    work definitions. Should the automatic path install those too, or only vocabulary changes, with
    anything else asking you first? This plan proposes the second.
16. **Changes nobody requested.** A module repository may release a change that no gap asked for (your
    own work there). Should Vector install it automatically like any other release? This plan says yes,
    because the loop is keyed on the repository, not on the request.
17. **Activation before G11.** Until a module can be replaced in a running process, activation restarts
    the Vector process. Is a restart of a few seconds acceptable in the meantime, or should R3 wait for
    R4?
18. **Authority.** The installing worker needs `admin` authority on the control listener. Where should
    that credential live, and is one privileged worker beside the server acceptable?
