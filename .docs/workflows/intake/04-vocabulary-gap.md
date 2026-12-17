# The vocabulary gap path

> **The v3 design governs.** Where this document differs from the v3 design, [10-intake-and-hot-upgrade.md](10-intake-and-hot-upgrade.md) governs. The replacement decisions are in "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md). The text below is kept unchanged for its rationale.
>
> **Amendment by the v3 design** (row "04 and 06" of "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md)): Keep namespace-local evidence, one authorized request and a resumable hold. Distinguish reject, missing dispatcher, unreleased work and blocked installation.

Labels (**Exists**, **Proposed**, **Inferred**, **Unverified**) are defined in [README.md](README.md).
Everything in this document is **Proposed** unless a citation says it exists.

Five definitions do this work ([02-work-queue-definitions.md](02-work-queue-definitions.md)):
`intake.gap-match` (agentic), `intake.gap-plan` (agentic), `intake.gap-file` (deterministic),
`intake.gap-observe` (deterministic), `intake.resume` (deterministic). Between filing and observing runs
the module release loop, nine `module.*` definitions described in
[09-module-release-loop.md](09-module-release-loop.md): it learns that the module repository has
released the vocabulary, and installs it into the running instance without a person.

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
| The server does not install modules by itself; an operator runs the instance script, which stages the working tree of the sibling repositories into the image and installs them with Vector stopped | `scripts/local-instance.mjs:6-8`, `:106-116`, `:224-238`; `docs/local-instance.md` |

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
  "request": null,                      // set by intake.gap-file: { "repository": …, "workItemId": "WI-0007", "status": "written" }
                                        // status is kept current by module.source-observe
  "release": null,                      // set by module.source-observe: the module-release that contains the work item
  "coverage": null,                     // set by intake.gap-observe: the schema or definition that covers the gap
  "history": []
}
```

Held items point to their gap with a relationship (`heldFor`, a core relationship definition from
`intake-item` to `vocabulary-gap`, same namespace, direct). An item of kind `fields` that was stored
anyway points to its gap with `lostDetailIn`, so the detail can be added when the type grows.

States: `open` → `planned` → `requested` → `covered` → `closed`; for a new module, `open` →
`new-module-approved` → `planned`; side states `awaiting-answer`, `stalled`, `dismissed`.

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
| `new-module`, setting `newModule: ask` (the default) | a `human-question`: confirm that a new module is wanted and its id; gap `awaiting-answer`, then `new-module-approved` |
| `new-module`, setting `newModule: auto` | gap `new-module-approved` |
| The proposed type name is already governed by another schema in the namespace | route forced to `extend` of the owning module, because installation would refuse the collision (`PostgresModuleInstallationService.ts:125-126`) |

A gap in `new-module-approved` is the target of `module.source-create`, which creates the repository
from a template, binds it to sdlc, registers it in Vector as a `module-source` record and writes the gap
`planned` ([09-module-release-loop.md](09-module-release-loop.md), section 1). Nothing edits the
instance's `.env`. The default asks first because a new repository is a lasting commitment and the
owner's instruction names the request, not the creation; open question 4 in
[07-roadmap.md](07-roadmap.md) asks whether `auto` should be the default.

The request text is written for a planner who has never seen the items. "Observed need" states the gap,
the demand count, and one or two example items **with their content reduced to field names and types
unless the namespace allows examples to leave Vector** (a module repository is a Git repository; item
content may be private). "Required behavior" states the record type or fields or relationship type
wanted, the catalog entry and definition artifact to add, that the catalog check must pass, that the
module version in `index.mjs` and `package.json` is raised, and that the change is backward compatible
with records already stored unless the request says why it cannot be. "Scope
limits" states that nothing outside the module repository changes.

## Filing (`intake.gap-file`, deterministic)

The target is a gap in `planned`. The work runs on a host worker that can reach the module repositories
(G7 in [02-work-queue-definitions.md](02-work-queue-definitions.md)).

1. Resolve the module repository from the gap's `module-source` record (its sdlc repository id and
   checkout).
2. Search the requests on the repository's primary branch for the line `Vector-Gap: <namespace>/<gap
   id>`. If one exists, take its work-item id and go to step 4.
3. Write the complete request document to a temporary file (front matter `title`, `priority` from
   demand with `medium` as the default, `authoredBy: vector-intake`, `fromRepository: vector`; the three
   body sections; the `Vector-Gap` line) and run
   `sdlc --repository <slug> work-item new --file <path> --json`. The command commits the request to the
   primary branch and reports the work-item id (`sdlc:SKILL.md` §3.1).
4. Write the gap's next version: `requested`, with the repository and the work-item id.

No person approves the request. This replaces the earlier version of this plan, which wrote a draft into
`requires-approval/` and waited for the user. The reasoning, the alternative (auto-approval of drafts
inside sdlc) and the sdlc change that records the rule are in
[09-module-release-loop.md](09-module-release-loop.md), section 1. In short:

- **Exists**: the command accepts a complete request file, and `authoredBy` and `fromRepository` are
  "not checked against any registry or identifier format" (`sdlc:SKILL.md:425-426`). The agent guard that
  blocks `work-item new` is a hook for sdlc's own agents (`sdlc:.claude/hooks/sdlc-agent-guard.mjs:18-21`);
  a Vector worker is not one of them. **Inferred**: the command therefore works from a Vector host
  worker. It was not run.
- **The gate that replaces the approval** is sdlc's acceptance stage, turned on in each module
  repository (`acceptance: "on"`, `sdlc:SKILL.md:3020-3024`; it is `"off"` by default,
  `sdlc:config/defaults.json`): the request acceptor accepts, rejects or escalates each request against
  the repository's guidelines.
- **It contradicts sdlc's stated rule** that "the user approves each request before the request filer
  files it" (`sdlc:SKILL.md:407`). That sentence is about agents' drafts, but the intent is plain. The
  owner's decision to automate overrides it for Vector's requests; sdlc's documentation should say so,
  which is one sdlc work item.

## Release and installation

A `complete` work item in the module repository changes nothing in Vector by itself. The module release
loop turns it into installed vocabulary:

1. `module.source-observe` reads the module repository's primary branch on a schedule, records each
   request's status on its gap, and creates a `module-release` record when the module tree has changed.
2. `module.release-fetch`, `module.release-verify`, `module.release-install` and
   `module.release-confirm` take that release from a commit to an active installation, with
   `module.compat-plan` and `module.release-rollback` for the two bad cases.

All of it is in [09-module-release-loop.md](09-module-release-loop.md).

## Observing and resuming (`intake.gap-observe`, `intake.resume`, deterministic)

`intake.gap-observe` targets gaps in `requested` (and `open` or `planned`, for coverage that arrives by
another route, such as an operator's manual installation). It runs when a `module-release` installed in
the namespace becomes `active`, when the installed vocabulary of the namespace changes (G5), and on a
schedule (G6).

1. **Coverage check, the only thing that releases items.** For a gap of kind `record-type` or `fields`:
   take up to five held items of the gap and run `intake.match`'s structural test and a schema lookup for
   the gap's proposed type against the current catalog. For kind `relationship-type`: look for an active
   definition whose predicate and endpoint types admit the pair that was missing. If the catalog now
   offers a candidate, the gap becomes `covered` with the covering schema or definition recorded.
   The check is deliberately loose: `covered` only sends the held items back through classification,
   where the schema gate decides each of them. An item that still does not fit becomes `unfit` again and
   joins or opens a gap.
2. **Not before the release is confirmed.** While a `module-release` of the covering module is
   `installed` and not yet `active`, the observer writes nothing. This keeps records from being created
   under a release that may still be rolled back.
3. **The bad cases.** `module.source-observe` has recorded the request's status on the gap. Request
   `rejected`, `withdrawn` or `abandoned`: the gap becomes `stalled` and a `human-question` asks whether
   to reroute, re-request or dismiss the gap (and with it, reject or keep holding the items). Work item
   `complete` and its release `active`, but the gap not covered: a new request is filed in the same
   repository with the held items' failing cases as evidence, once; a second miss raises the question.

`intake.resume` targets a gap in `covered`. It writes a new `normalized` version for up to a batch of
held items (start 50) with a history line naming the gap, removes nothing, and writes the gap's next
version: `covered` again with a progress count while items remain, `closed` when none do.

### Why installation is the signal and sdlc completion is not

The vocabulary exists for intake only when a module version containing it is installed and active in the
namespace. sdlc completion is therefore the trigger for the release loop, and the release becoming
`active` is the trigger for resuming. Two requests may land in one release, and one request may need a
second release after a failed verification; keying the resume on the installed vocabulary handles both
without bookkeeping.

## What a held item costs

Nothing in the queue: no entry, no attempt, no lease. A held item is one record version and one edge.
`vector intake list --state held` and the gap's demand count make the backlog visible, and the scheduled
observe pass raises a question for any gap older than a configured age that is still `open` or `stalled`.
