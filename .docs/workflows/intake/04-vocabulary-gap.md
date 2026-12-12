# The vocabulary gap path

Labels (**Exists**, **Proposed**, **Inferred**, **Unverified**) are defined in [README.md](README.md).
Everything in this document is **Proposed** unless a citation says it exists.

Five definitions do this work ([02-work-queue-definitions.md](02-work-queue-definitions.md)):
`intake.gap-match` (agentic), `intake.gap-plan` (agentic), `intake.gap-file` (deterministic),
`intake.gap-observe` (deterministic), `intake.resume` (deterministic).

## What exists

### In Vector

| Fact | Source |
| --- | --- |
| A domain module is its own repository named `vector-module-<moduleId>` | `src/core/modules/moduleLocations.ts:12-17` |
| A module contributes schemas, relationship definitions, commands and optional providers and work definitions | `src/core/modules/domainModule.ts:117-145` |
| Its catalog (`module-catalog.json`) lists each definition artifact with a kind and an install status; only `core-bootstrap` and `phase-N-enabled` entries are installable | `src/core/schemas/ModuleCatalog.ts:4`, `:48-49` |
| Before installation, the contributions must match the catalog-selected artifacts exactly, and the artifacts are audited | `src/core/modules/ModuleDefinitionPreflight.ts:18-36` |
| A module source must be inside a trusted root, contain no symbolic link, and match its declared sha256 tree integrity | `src/core/modules/NodeModuleSourceVerifier.ts:22-28`, `:34-37`, `:80-94` |
| Installation is one transaction per namespace; its outcome is `installed`, `upgraded` or `unchanged` | `src/core/modules/PostgresModuleInstallationService.ts:54-94`, `:70` |
| A schema whose target type is already governed by another schema is refused | `PostgresModuleInstallationService.ts:125-126` |
| A schema change that is incompatible with stored records, or a relationship policy change over existing edges, needs an explicit compatibility plan | `PostgresModuleInstallationService.ts:74-85`, `:100-111` |
| The server does not install modules by itself; an operator runs the instance script, which stages modules from the sibling repositories and installs them | `docs/local-instance.md` ("Module selection" and the lines before it) |

### In sdlc

| Fact | Source |
| --- | --- |
| A request is `.docs/work-items/WI-####/work-item-request.md`, a front-matter document (`title`, `priority`, optional `authoredBy`, `fromRepository`, `dependsOn`, …) committed to the primary branch by `sdlc work-item new` | `sdlc:SKILL.md` §3.1 (line 380); `sdlc:schemas/work-item-request/v2/work-item-request.schema.json` |
| No agent runs `sdlc work-item new`. An agent writes a draft; the user approves or rejects it; the request filer files approved drafts | `sdlc:SKILL.md` §3.1, §3.8 (line 1143); `sdlc:.claude/hooks/sdlc-agent-guard.mjs:18-21`, `:996` |
| Drafts live in the repository's main checkout under `.claude/.scratch/sdlc-work-item-new/`, in `requires-approval/`, `accepted/`, `rejected/`, `failed/`; the directory is ignored by Git | `sdlc:SKILL.md` §3.8 |
| A draft is `<key>.md` with front matter `title`, `priority`, `requestedBy`, `fromRepository`, `key`, and a body with the sections "Observed need", "Required behavior", "Scope limits" | `sdlc:SKILL.md` §3.8 |
| The filed request's commit carries the line `Request-Draft: <key>` | `sdlc:SKILL.md:1190` |
| A filed request is checked against the repository's guidelines and gets an `acceptance` decision (`accepted` or `rejected`) | `sdlc:SKILL.md` §3.6 (line 934), §3.7 (line 1028) |
| `sdlc --repository <name>` runs a command in another registered repository; `sdlc work-item list --json` reports each work item's status | `sdlc:README.md` ("Commands"); `sdlc:src/cli/main.ts:18-19`; observed output of `work-item list --json` on 2026-12-12 with statuses `written`, `planned`, `active`, `complete`, `withdrawn` |
| A repository uses sdlc after it is bound: one commit adds `.sdlc/binding.json` | `sdlc:README.md` ("The installed model") |

None of the four module repositories is bound to sdlc today: `vector-module-habits`,
`vector-module-personal`, `vector-module-sdlc` and `vector-module-temporal-portability-audit` have no
`.sdlc/` directory (listed on 2026-12-12). Vector is not bound either. Both are prerequisites
([07-roadmap.md](07-roadmap.md)).

## The `vocabulary-gap` record

A core record type, `recordKind: 'internal'`, one per distinct missing piece of vocabulary in a
namespace.

```jsonc
{
  "state": "open",
  "kind": "record-type" | "fields" | "relationship-type",
  "description": "A place to record a completed workout with duration and effort",
  "proposedLogicalType": "workout-session",
  "exampleFields": { "durationMinutes": 45, "effort": "hard" },
  "nearestModule": "habits",            // from classification; null when none is close
  "route": null,                        // set by intake.gap-plan: { "action": "extend" | "new-module", "moduleId": … }
  "demand": { "items": 3, "firstSeen": "…", "lastSeen": "…" },
  "request": null,                      // set by intake.gap-file: { "repository": …, "draftKey": …, "workItemId": null, "status": null }
  "coverage": null,                     // set by intake.gap-observe: the schema or definition that covers the gap
  "history": []
}
```

Held items point to their gap with a relationship (`heldFor`, a core relationship definition from
`intake-item` to `vocabulary-gap`, same namespace, direct). An item of kind `fields` that was stored
anyway points to its gap with `lostDetailIn`, so the detail can be added when the type grows.

States: `open` → `planned` → `requested` → `covered` → `closed`; side states `awaiting-answer`, `stalled`,
`dismissed`.

## Deduplication (`intake.gap-match`, agentic)

The target is an item in `unfit`. Its classification holds `missingVocabulary`.

1. **Context.** The item's `missingVocabulary` and every gap of the namespace that is not `closed` or
   `dismissed` (description, proposed type, example fields, kind, demand). The number of open gaps is
   expected to be small; if it exceeds the context bound, the nearest by text search are given.
2. **Model output.** `{ "match": "<gap logical id>" | null, "confidence": …, "mergedDescription": …,
   "rationale": … }`. For a new gap it also normalizes the proposed type name to the catalog's naming
   style.
3. **Validator.** A named gap must exist, be in the namespace, and have the same `kind`.
4. **Materializer, one mutation plan.**
   - Match at or above the `sameGap` setting (start 0.80, not calibrated): the item becomes `held` with a
     `heldFor` edge to that gap, and the gap gets a new version with the demand count raised and, when
     the description changed materially, the merged description. A demand-only change keeps the gap's
     state; a gap already `requested` is not requested again.
   - Otherwise: a new gap in `open` is created, and the item becomes `held` on it.

Two attempts running at once could each create a gap for the same need. The plan's idempotency covers a
repeat of one attempt, not that race; the periodic `intake.gap-observe` pass therefore also merges two
open gaps whose normalized `proposedLogicalType` and `kind` are equal (the older one survives, the
younger becomes `dismissed` with `mergedInto`, and its items are re-pointed in batches).

Requests are deduplicated a second time by construction: the draft key is derived from the gap's logical
id (`vector-gap-<logicalId>`), a draft is a file named by its key, and the filed request carries that
key. One gap can produce one draft.

## Extension or new module (`intake.gap-plan`, agentic)

The target is a gap in `open`.

- **Context.** The gap, the catalog of the namespace, and the list of installed modules with their
  descriptions (`VdbDomainModule.describe`, `domainModule.ts:121`).
- **Output.** `{ "action": "extend" | "new-module", "moduleId": …, "confidence": …, "requestTitle": …,
  "observedNeed": …, "requiredBehavior": …, "scopeLimits": … }`: the route and the three body sections of
  an sdlc draft.
- **Decision rules, applied by the validator and materializer, not by the model.**

| Case | Result |
| --- | --- |
| `extend`, the module is installed in the namespace, confidence at or above `autoRoute` (start 0.80), and the gap's demand has reached `minDemand` (start 1) | gap `planned` |
| `extend` below `autoRoute`, or two modules are plausible owners | a `human-question` listing the modules; gap `awaiting-answer` |
| `new-module` | always a `human-question`: confirm that a new module is wanted, its id, and who creates the repository; gap `awaiting-answer` |
| The proposed type name is already governed by another schema in the namespace | route forced to `extend` of the owning module, because installation would refuse the collision (`PostgresModuleInstallationService.ts:125-126`) |

Why a new module always asks: a module repository does not exist until someone creates it, binds it to
sdlc and adds it to the instance's trusted module configuration. None of those steps can be done by a
request inside a repository that does not exist. After the owner answers, the repository is created
(by hand, or by a bootstrap script that is itself an sdlc work item, see open question 4 in
[07-roadmap.md](07-roadmap.md)), and the gap is `planned` with that repository as its target.

The draft text is written for a planner who has never seen the items. "Observed need" states the gap,
the demand count, and one or two example items **with their content reduced to field names and types
unless the namespace allows examples to leave Vector** (a module repository is a Git repository; item
content may be private). "Required behavior" states the record type or fields or relationship type
wanted, the catalog entry and definition artifact to add, and that the catalog check must pass. "Scope
limits" states that nothing outside the module repository changes.

## Filing (`intake.gap-file`, deterministic)

The target is a gap in `planned`. The work runs on a host worker that can reach the module repositories
(G7 in [02-work-queue-definitions.md](02-work-queue-definitions.md)).

1. Resolve the module repository from the sdlc registry by directory name `vector-module-<moduleId>`
   (`sdlc repository list`).
2. Write `<main checkout>/.claude/.scratch/sdlc-work-item-new/requires-approval/vector-gap-<id>.md` as a
   new file, with front matter `title`, `priority` (from demand: `medium` by default), `requestedBy:
   vector-intake`, `fromRepository: vector`, `key`, and the three body sections. If the file, or a
   request commit with `Request-Draft: vector-gap-<id>`, already exists, write nothing.
3. Write the gap's next version: `requested`, with the repository and the draft key.

Three things about this step are not established and are stated as such:

- **Inferred**: a process that is not an sdlc agent may place a draft in that directory. sdlc documents
  the directory as the place where agents write drafts (`sdlc:SKILL.md` §3.8) and the format is fully
  specified, but no sdlc document names an external writer.
- **Unverified**: whether `requestedBy: vector-intake` and `fromRepository: vector` are acceptable
  values. sdlc states the two are "not checked against any registry or identifier format"
  (`sdlc:SKILL.md` §3.1), which suggests they are.
- **A human gate**: the draft waits until the user approves it in a dispatcher session of the module
  repository, and it is filed only while that repository's request filer runs (`sdlc:SKILL.md` §3.8).
  Vector does not run `sdlc work-item new` itself. That command would work from a process outside the
  agent guard (`sdlc:.docs/inter-repository-notifications.md`, fact 11, describes filing in another
  repository), but sdlc's rule is that the user approves every request, and bypassing it is the owner's
  decision, not this plan's (open question 3).

## Observing and resuming (`intake.gap-observe`, `intake.resume`, deterministic)

`intake.gap-observe` targets gaps in `requested` (and `open` or `planned`, for coverage that arrives by
another route). It runs when the installed vocabulary of the namespace changes (G5) and on a schedule
(G6).

1. **Coverage check, the only thing that releases items.** For a gap of kind `record-type` or `fields`:
   take up to five held items of the gap and run `intake.match`'s structural test and a schema lookup for
   the gap's proposed type against the current catalog. For kind `relationship-type`: look for an active
   definition whose predicate and endpoint types admit the pair that was missing. If the catalog now
   offers a candidate, the gap becomes `covered` with the covering schema or definition recorded.
   The check is deliberately loose: `covered` only sends the held items back through classification,
   where the schema gate decides each of them. An item that still does not fit becomes `unfit` again and
   joins or opens a gap.
2. **Request status, for visibility and for the bad cases.** Find the work item whose request commit
   carries `Request-Draft: <key>`; read its status with `sdlc --repository <name> work-item list --json`.
   Record it on the gap. Draft in `rejected/`, or request `rejected`, `withdrawn` or `abandoned`: the gap
   becomes `stalled` and a `human-question` asks whether to reroute, re-request or dismiss the gap (and
   with it, reject or keep holding the items). Work item `complete` but the gap not covered after the
   next installation: the same question, with that fact.
3. **Nothing else.** The observer never installs a module.

`intake.resume` targets a gap in `covered`. It writes a new `normalized` version for up to a batch of
held items (start 50) with a history line naming the gap, removes nothing, and writes the gap's next
version: `covered` again with a progress count while items remain, `closed` when none do.

### Why installation is the signal and sdlc completion is not

A work item that is `complete` in the module repository changes nothing in Vector. The vocabulary exists
for intake only when a module version containing it is installed in the namespace, which today is an
operator step (`docs/local-instance.md`) guarded by source trust, integrity and compatibility checks.
That is the second human gate. Automating it means letting queue work run an installation against the
live instance, with the trust configuration and, when needed, a compatibility plan "approvedBy" someone
(`src/core/modules/moduleInstallation.ts:11-15`). This plan does not propose that; it is open question 5.

## What a held item costs

Nothing in the queue: no entry, no attempt, no lease. A held item is one record version and one edge.
`vector intake list --state held` and the gap's demand count make the backlog visible, and the scheduled
observe pass raises a question for any gap older than a configured age that is still `open` or `stalled`.
