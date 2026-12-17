# The module release loop: request, notification, installation

> **The v3 design governs.** Where this document differs from the v3 design, [10-intake-and-hot-upgrade.md](10-intake-and-hot-upgrade.md) governs. The replacement decisions are in "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md). The text below is kept unchanged for its rationale.
>
> **Amendment by the v3 design** (row "07 and 09" of "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md)): Primary branch is configured. sdlc owns tags. Promote after private confirmation. Repeated installations have separate attempts. Restart is a recovery path.

Labels (**Exists**, **Proposed**, **Inferred**, **Unverified**) are defined in [README.md](README.md).
Everything in this document is **Proposed** unless a citation says it exists.

The owner decided on 2026-12-13 that module installation and upgrade are automated. This document
describes the closed loop that follows from it:

```text
 held item ─> vocabulary gap ─> request filed in the module repository        (section 1)
                                        │  sdlc: accept, plan, implement, review, integrate
                                        v
              Vector learns that the primary branch has a new release          (section 2)
                                        │
                                        v
   fetch ─> verify ─> install ─> activate ─> confirm      (or roll back)       (section 3)
                                        │
                                        v
                         held items are classified again                       (section 4)
```

Every box is work defined by a work queue definition. The nine definitions of sections 1 to 3 that are not intake's are named
`module.*`, not `intake.*`: releasing and installing modules is a concern of the runtime, and intake is
one consumer of it.

## What exists today

### Installation

| Fact | Source |
| --- | --- |
| The instance script states that "normal server startup never resets storage or installs modules implicitly" | `scripts/local-instance.mjs:6-8` |
| The modules to install are named in `VECTOR_MODULES`, from the environment or `.env` | `scripts/local-instance.mjs:23-28` |
| `stageModules()` copies the working tree of each `vector-module-<id>` beside this checkout into `build/modules`, without `.git` and `node_modules` | `scripts/local-instance.mjs:102-116` |
| The image bakes that directory in | `docker/vector/Dockerfile:15` (`COPY build/modules ./modules`) |
| The script computes each module's tree integrity and writes the install candidates, with trusted root `/app/modules`, `requiredIntegrity: true`, into `.vector-instance/vdbrc.json`, which the container mounts read-only as `/app/.vdbrc.json` | `scripts/local-instance.mjs:90-100`, `:126-160`; `compose.yaml:64` |
| `release()` stops Vector, rebuilds the image, migrates, runs `module install <id> --expected-version` for each module in a one-off container with `--local`, and starts Vector again | `scripts/local-instance.mjs:162-165`, `:224-238` |
| `rollback` restarts a previous image with its saved candidate configuration; it "does not run migrations or reinstall modules" | `scripts/local-instance.mjs:240-251`; `docs/local-instance.md:69` |
| The container has a second trusted root, a host directory mounted read-only | `compose.yaml:42`, `:63` |
| Install candidates are read from configuration when a process starts | `src/core/cli/runtimeStartup.ts:80-81`; `src/core/config/resolveConfig.ts:84-92` |
| A candidate resolver is an interface with one method, `load(moduleId)` | `src/core/modules/moduleInstallation.ts:35-37` |
| The verifier requires a local source to be inside a trusted root, refuses symbolic links, requires a declared integrity when the policy says so, and compares it with the tree's sha256 | `src/core/modules/NodeModuleSourceVerifier.ts:22-28`, `:34-37`, `:80-94` |
| The loader imports an entrypoint with the integrity as part of the URL, "a changed release must not reuse a prior ESM namespace" | `src/core/modules/NodeModuleLoader.ts:16-19` |
| `module install` is a command of authority class `admin` | `src/commands/module-install.command.ts:6` |
| The server has a control listener that accepts `maintenance` and `admin` commands, separate from the `user` listener | `src/server/main.ts:138-139`; `src/server/httpServer.ts:104-110` |
| The server runs commands one at a time | `src/server/main.ts:85-89` |
| A running process loads modules once, at start: active installations are read, verified, loaded and registered, and the command registry is composed | `src/core/cli/runtimeStartup.ts:75-97` |
| The module registry refuses a second registration of a module id, with the same identity or another | `src/core/modules/moduleRegistry.ts:49-54` |
| Two active installations of one module id with different identities (in different namespaces) are a conflict at start | `src/core/modules/TrustedModuleRuntimeLoader.ts:33-45` |
| Work definitions are admitted once, when the readiness cycle is constructed | `src/server/agentWorkReadinessCycle.ts:122-131` |
| A definition's module release is bound as `resident-until-drained` | `src/core/agentWork/contracts.ts:8-13` |
| Installation is one transaction; identical fingerprint is `unchanged`; an incompatible schema or a changed relationship policy over existing edges needs a compatibility plan with `id`, `approvedBy`, `description` | `src/core/modules/PostgresModuleInstallationService.ts:54-94`, `:100-115`; `moduleInstallation.ts:11-15` |
| The plan is "durable operator intent, not an implicit bypass: a future migration executor owns applying any payload remediation" | `moduleInstallation.ts:6-10` |
| Each installation appends a row to `module_source_revisions` | `src/core/modules/PostgresModuleInstallationRepository.ts:33` |
| The four module repositories have no tags and no remotes; each is on `main`; each declares its version as a constant in `index.mjs` (`1.0.0` in habits and personal) | `git tag`, `git remote`, `git branch --show-current` in each, 2026-12-13; `habits:index.mjs:8` |

### sdlc

| Fact | Source |
| --- | --- |
| `sdlc work-item new` commits a request to the primary branch with an isolated index; `--file` commits a complete request document; `--authored-by` and `--from-repository` are "not checked against any registry or identifier format"; `--json` reports the new work-item id | `sdlc:SKILL.md` §3.1 (from line 380; quote at 425-426) |
| `sdlc --repository <name>` runs a command in another registered repository | `sdlc:src/cli/main.ts:18-19` |
| The agent guard blocks `work-item new` for every sdlc agent; it is a Claude Code hook | `sdlc:.claude/hooks/sdlc-agent-guard.mjs:18-21`, `:996` |
| Drafts in `requires-approval/` are approved only by the dispatcher on the user's message; the filer files `accepted/` drafts | `sdlc:SKILL.md` §3.8 (line 1143); `sdlc:.claude/agents/sdlc-claude-entry.md:60-63`, `:173-174` |
| After filing there is an acceptance stage: with `acceptance: "on"`, a request without a decision is classified `accept`, and the request acceptor accepts it, rejects it with the clauses it breaks, or flags it for the owner, against `.docs/repository-guidelines.md`. The key is `"off"` by default | `sdlc:SKILL.md:3020-3024`, §3.6, §3.7; `sdlc:config/defaults.json`; `sdlc:.docs/work-item-request-acceptance/stage.md` |
| The integrator lands every work item with `git merge --no-ff` in the main checkout and "never pushes or tags" | `sdlc:.claude/agents/sdlc-integrator.md:6`, `:34-35`, `:76` |
| The `post-merge` hook prints a reminder and a binding-change notice; it calls nothing | `sdlc:scripts/git_hooks.mjs:224-231` |
| The orchestrator's event log is `<git-common-dir>/sdlc-orchestrator/events.jsonl`, local and never committed | `sdlc:.claude/scripts/sdlc-orchestrator-lib.mjs:25`, `:556-560` |
| A work item is complete when its `work-item.json` reads `complete` on the primary branch of the checkout | `sdlc:.docs/inter-repository-notifications.md`, fact 13 |
| sdlc compared three ways for one repository to learn of another's completion (read on an interval; pushed wake-up; watching refs) and recommends reading committed records on an interval, with wake-ups as a later addition. It ruled out durable message queues, forge webhooks and fetching remotes | `sdlc:.docs/inter-repository-notifications.md` ("Options" from line 161, "Ruled out" from 306, "Recommendation" from 321; line 356: options B and C "stay possible later") |
| An sdlc session for a repository is started with `scripts/launch.mjs`, which runs `claude --agent sdlc-claude-entry` | `sdlc:scripts/launch.mjs:3`, `:95-122` |

## 1. Unsupported item to request, without a person

### What stands in the way

The draft path ends in `requires-approval/`, where only the user's message moves a draft on. That is the
one step of the filing path that cannot be automatic as built.

### Options

| | A. Auto-approve drafts of a trusted requester | B. File directly with the existing command | C. Leave drafts for the user |
| --- | --- | --- | --- |
| How | Vector writes the draft; sdlc's dispatcher approves it without asking when `requestedBy` is on a configured list | A Vector host worker runs `sdlc --repository vector-module-<id> work-item new --file <request.md> --json` | As planned before |
| sdlc changes | A policy key in `sdlc-config`; the dispatcher's definition (`sdlc-claude-entry.md`); the state script's `request approve` (`sdlc-orchestrator-state.mjs`); the guard's rule that only the dispatcher approves "and only on the user's answer" (`sdlc-agent-guard.mjs`, near line 996) | None in code. A statement in `SKILL.md` §3.1 that a registered external requester may file, and the acceptance stage turned on in the module repositories | None |
| Filed when | Only while a dispatcher session and its request filer run in the module repository | At once, whether or not a session runs | When the user approves |
| Gate that replaces the approval | The acceptance stage | The acceptance stage | The user |
| Automatic | Yes | Yes | No |

### Recommendation: B, with the acceptance stage as the gate

1. **Vector files directly.** `intake.gap-file` (deterministic, host worker) writes the complete request
   document to a temporary file and runs `sdlc --repository <slug> work-item new --file <path> --json`.
   Front matter: `title`, `priority`, `authoredBy: vector-intake`, `fromRepository: vector`. Body: the
   three sections "Observed need", "Required behavior", "Scope limits", and one line
   `Vector-Gap: <namespace>/<gap logical id>`.
2. **The request states the release contract** in "Required behavior": the vocabulary wanted; the catalog
   entry and definition artifacts; **the module version in `index.mjs` and `package.json` is raised**;
   the change is backward compatible with records already stored, or the request says why it cannot be.
3. **Idempotency.** The gap stores the returned work-item id. Before filing, the work searches the
   primary branch's requests for the `Vector-Gap` line, so a repeat after an attempt that ended
   `executed-not-recorded` files nothing twice.
4. **The gate is sdlc's own.** Each module repository sets `acceptance: "on"` in its committed
   `.sdlc/config.json` and has repository guidelines that say what vocabulary it owns. The request
   acceptor then accepts, rejects or escalates each of Vector's requests. A rejection is read back by
   section 2 and becomes a `human-question` in Vector.
5. **sdlc records the rule.** One sdlc work item: document in `SKILL.md` §3.1 that a non-agent requester
   may file with `work-item new` when the target repository has acceptance on, and make the acceptor
   treat a request with an `authoredBy` outside the repository's agents no differently. This is a
   change of sdlc's stated policy ("the user approves each request before the request filer files it", `sdlc:SKILL.md:407`) and is the owner's to make in
   that repository; the command itself already permits it.

Why not A: it needs four coordinated changes inside sdlc's orchestrator and files nothing unless a
session is running. It remains the better choice if the owner wants every request to pass through the
draft queue for audit.

### A new module repository

`intake.gap-plan` decides `new-module` ([04-vocabulary-gap.md](04-vocabulary-gap.md)). What follows is
the definition `module.source-create` (deterministic, host worker):

1. Create `vector-module-<id>` beside the other module repositories from a template (a catalog with no
   definitions, an `index.mjs` at version `0.1.0`, the test and audit scripts of the existing modules).
2. Bind it to sdlc (`node scripts/install.mjs --bind`, `sdlc:README.md`, "The installed model"), write
   its `.docs/repository-guidelines.md` from the gap's description, and set `acceptance: "on"`.
3. Create its `module-source` record in Vector (section 3.1).
4. Write the gap's next version, `planned`, so that `intake.gap-file` files the first request there.

Whether step 1 runs without asking is a setting, `newModule: ask | auto`. With `ask`, `intake.gap-plan`
raises a `human-question` first, as before. The owner's instruction covers "a new request to that
repository"; whether creating a repository is also unattended is open question 4 in
[07-roadmap.md](07-roadmap.md). The template does not exist; where it lives is part of that question.

### What is still not automatic on the sdlc side

A filed request is worked on only while an sdlc dispatcher session runs in that repository. Starting one
is `scripts/launch.mjs`, which runs an interactive Claude Code session. Whether it can run unattended
was not checked (**Unverified**). "Get the appropriate repo working on it" therefore has one more
dependency than this plan can remove: someone or something keeps a session running in each module
repository (open question 3).

## 2. Completion to notification

Vector must learn two things: that the work item is complete (or rejected, withdrawn, abandoned), and
that the primary branch now holds a module tree worth installing.

### Options

| | A. Vector reads the repository on a schedule | B. sdlc pushes to Vector | C. A Git hook in the module repository pushes to Vector | D. Vector watches the repository's refs |
| --- | --- | --- | --- | --- |
| How | Scheduled queue work on a host worker reads the primary branch of each registered module repository with local Git reads | The integrator, or a new sdlc step after the merge, calls Vector's HTTP API | The repository's `post-merge` hook calls Vector | A file-system watcher on `refs/heads` wakes the reader |
| Lost notification | Cannot happen: every pass derives the state from committed records | Lost when Vector is down, unless sdlc queues and retries | Same as B; also fires for merges that are not releases | Falls back to A |
| sdlc change | None | A notifier, and sdlc learning who depends on a repository, which its own design excludes (option B there, "The sender must know its receivers") | None in sdlc; a line outside sdlc's managed hook block in each repository | None |
| Vector change | The schedule event source (G6) | An endpoint, and the reader anyway, because a push cannot be the source of truth | Same as B | A watcher process, which is a service outside the queue |
| Latency | One schedule interval | Immediate | Immediate | Immediate |
| Fits "all automated work is queue work" | Yes | The reader does; the endpoint is only a trigger | Same as B | No |

### Recommendation: A as the source of truth, with an optional wake-up

- **`module.source-observe`** (deterministic, host worker, schedule and wake-up). For each `module-source`
  record:
  1. Read the primary branch tip of the registered checkout (`git rev-parse`), without fetching. If it is
     the tip already recorded, stop.
  2. Read the module version and the catalog at that commit with `git show <commit>:index.mjs` and
     `git show <commit>:module-catalog.json`, never the working tree.
  3. Read work-item statuses with `sdlc --repository <slug> work-item list --json` and record, on each
     gap whose request is there, its status. `rejected`, `withdrawn` or `abandoned` makes the gap
     `stalled` and raises a `human-question` ([04-vocabulary-gap.md](04-vocabulary-gap.md)).
  4. **A release candidate exists** when the tip differs from the commit of the release that is installed
     and the module tree differs from it (compared by Git tree id, ignoring `.docs/`, `.sdlc/`,
     `.claude/`, `tests/` and `scripts/`). Then create a `module-release` record in state `detected`
     with the repository id, the commit, the version read at that commit, and the work items completed
     since the last release.
  5. Write the `module-source` record's next version with the tip observed.
- **The wake-up.** `vector module source observe --module <id>` writes a new version of the
  `module-source` record with `observeRequested`, which the queue discovers at once. Anything may call
  it: a line in a module repository's `post-merge` hook outside sdlc's managed block ("hook content
  outside the managed block still runs", `sdlc:README.md:294`), or a person. It carries no
  status, so a lost or repeated call is harmless. This is sdlc's own conclusion applied to Vector: read
  the committed record; treat a push only as a reason to read sooner.

This follows sdlc's recommendation for its own repositories and for the same reasons: transient,
self-healing, and no knowledge of dependents inside the dependency.

**What counts as a release.** The module repositories have no tags and no remotes, and the integrator
does not tag. This plan therefore does not depend on tags: a release is a commit on the primary branch,
identified by its commit id and the integrity of its module tree, and the `module-release` record in
Vector is the registry of releases. If the owner prefers tags as the release marker, step 4 changes to
"a new tag `v<version>` exists" and something must create the tag (open question 14).

## 3. Automated installation and upgrade

No image rebuild and no downtime. Six parts.

### 3.1 Records

Two core record types, `recordKind: 'system'`, in the `default` namespace because a process loads one
release of a module for all namespaces (`src/core/modules/TrustedModuleRuntimeLoader.ts:33-45`):

```jsonc
// module-source: one per module repository Vector may install from
{ "moduleId": "habits", "repositoryId": "…",            // sdlc registry id
  "checkout": "<absolute path on the host worker>", "primaryBranch": "main",
  "namespaces": ["personal"],                           // where its releases are installed
  "state": "active",                                    // active | paused
  "registeredBy": { "kind": "human-question" | "bootstrap", "ref": … },
  "lastObserved": { "commit": "…", "at": "…" }, "observeRequested": null }

// module-release: one per release candidate
{ "moduleId": "habits", "moduleVersion": "1.1.0", "commit": "…",
  "sourceKind": "local-path", "sourceLocation": "/var/lib/vector/module-store/habits/1.1.0-3fa9c1d2e4b7",
  "entrypoint": "index.mjs", "sourceIntegrity": "sha256:…",
  "workItems": ["WI-0007"], "previousRelease": <reference>,
  "state": "detected",   // detected | fetched | verified | installed | active | superseded;
                         // incompatible | awaiting-answer | plan-approved | rejected | confirm-failed | rolled-back | suspect | reported
  "verification": null, "compatibilityPlan": null, "installations": [], "history": [] }
```

A brand-new module is registered by creating its `module-source` record
(`module.source-create`, or the existing modules once by a bootstrap command). Nothing edits `.env`:
`VECTOR_MODULES` is read only by `scripts/local-instance.mjs`, which this loop does not use.

### 3.2 The module store and the trust verifier

- **The store.** A directory on the host, `<instance directory>/module-store/`, with one immutable
  directory per release: `<moduleId>/<version>-<first 12 hex of integrity>/`. It is mounted read-only in
  the runtime container at one fixed path, and that path is one entry of `trustedLocalRoots`. This is
  the arrangement the container already has for its second trusted root (`compose.yaml:42`, `:63`); the
  change is a stable path and a durable host directory instead of `build/modules`. Adding the mount is
  a one-time change of `compose.yaml` with one restart. After that, a new release directory appears in
  the running container without a restart (**Inferred** from how a bind mount behaves; not tested).
- **`module.release-fetch`** (deterministic, host worker). `git archive <commit>` of the module
  repository, extracted into a new store directory, leaving out `.git` by construction and the same
  directories the observer ignores. It never reads the working tree. It then computes the tree
  integrity with the algorithm the verifier uses (`NodeModuleSourceVerifier.ts:80-94`; the instance
  script has the same algorithm at `scripts/local-instance.mjs:90-100`), and writes the release's next
  version, `fetched`, with the declared source.
- **The verifier is unchanged.** It still requires the source inside a trusted root, no symbolic link,
  and an integrity that matches (`requiredIntegrity` stays `true`). The store adds one root; it removes
  no check.
- **Candidates come from records.** A candidate resolver that loads the `module-release` record named
  in the install request replaces the configuration list for this path (the interface exists,
  `moduleInstallation.ts:35-37`; the record-backed implementation and `module install --release <id>`
  are proposed). The configuration list keeps working for the instance script.
- **A module release must be self-contained.** Today's staging leaves out `node_modules`
  (`local-instance.mjs:114`), so installed modules already run without their own dependencies. The
  `package.json` of each of the four module repositories declares `devDependencies` only (read
  2026-12-13). A future module with runtime dependencies would need them vendored into its tree.
- **Who may add a release.** Creating a `module-release` record names code the runtime will execute. It
  is created only by `module.source-observe`, only for a registered `module-source`, and the install
  command requires `admin` authority. The checks that remain between an agent's commit in a module
  repository and code running in Vector are: sdlc's review and gates there, section 3.3, and the
  verifier. That is the trade the automation decision makes; it is listed under risks in
  [07-roadmap.md](07-roadmap.md).

### 3.3 Verification before installing

**`module.release-verify`** (deterministic). It runs in the server through the control listener, and
changes nothing that survives:

1. Verify the source and load the candidate in the process without registering it (the loader's
   integrity cache key allows a second version of a module in one process, `NodeModuleLoader.ts:16-19`).
2. Preflight: the definition audit and the catalog match (`ModuleDefinitionPreflight.ts:18-36`); every
   schema compiles.
3. **Scratch namespace, inside a transaction that is always rolled back.** Create a scratch namespace,
   run the real installation steps for the candidate there, create one record per record type from the
   examples the module ships (a **Proposed** optional `examples` list per catalog entry) and, for a
   release that answers a gap, from up to five held items' extracted payloads; create one edge per
   relationship definition between example records. Then roll back.
4. **Compatibility against each real namespace, in a rolled-back transaction.** Run the installation
   steps for each namespace in `module-source.namespaces` and collect what they refuse: schema
   incompatibility with stored records and changed relationship policy over existing edges
   (`PostgresModuleInstallationService.ts:74-85`, `:100-111`).
5. Version rule: the version must differ from the installed one when the tree differs. A release that
   reuses a version is `rejected`.
6. Composition: the new command set must not collide with the core's or another module's
   (`runtimeStartup.ts:108-126`).
7. Scope of the change: compare the candidate's contributions with the installed release's. A release
   that changes only schemas and relationship definitions continues. A release that adds or changes
   commands, validators, workflow providers or work definitions (`domainModule.ts:117-145`) is reported
   as `incompatible` with reason `code-change`, and the question of section 3.5 is asked directly: such
   a release adds behavior, and an item's content must not be able to obtain that unattended (open
   question 15 in [07-roadmap.md](07-roadmap.md)). Every release changes `index.mjs` at least by its
   version, so the comparison is of the loaded contributions, not of files.

Why the scratch installation is rolled back and not committed: a committed installation of a second
identity of the same module id, in any namespace, is a conflict the next time a process starts
(`TrustedModuleRuntimeLoader.ts:33-45`). A rolled-back transaction gives the same checks without that
window.

Steps 3 and 4 need something that does not exist: `install` opens its own transaction
(`PostgresModuleInstallationService.ts:54-94`), so a **Proposed** dry-run form of the installation
service runs the same steps and always rolls back. Likewise the `module install` command takes only
`--expected-version` today (`src/commands/module-install.command.ts:6-9`); `--release <id>` and a
compatibility-plan option are proposed.

Result: `verified`; `incompatible` with the list from step 4 or the reason of step 7; or `rejected` with
the failed check.
A `rejected` release is the target of **`module.release-report`** (deterministic, host worker), which
files a request in the module repository with the same command and the same idempotency rule as
`intake.gap-file` (a line `Vector-Release: <release id>`), the failed check as "Observed need", and
then marks the release `reported`. A release that cannot be installed is the repository's defect, so no
person is asked. A limit stops a loop: after `maxReports` (start 2) consecutive rejected releases of one
module, the next one raises a `human-question` instead.

### 3.4 Installation and activation without downtime

**`module.release-install`** (deterministic), for a `verified` release, or an `incompatible` one with an
approved plan:

1. Build the next runtime generation beside the current one: the module registry with the candidate in
   place of the previous release, the composed command registry, and the admitted work definitions.
   Any failure here ends the attempt with nothing changed.
2. Run the installation for every namespace of the module source, with `expectedVersion` and, when
   present, the compatibility plan, appending the journal changes of G5. Today
   `ModuleInstallationService.install` is one transaction per namespace
   (`PostgresModuleInstallationService.ts:54-94`). Because two namespaces with different releases of one
   module are a conflict at the next start (`TrustedModuleRuntimeLoader.ts:33-45`), the automated path
   needs all namespaces in one transaction: a **Proposed** `installAll` on the service.
3. Swap the generation as one step in the server's command queue (`main.ts:85-89`), so no command sees
   half of each. Work already leased under the previous release finishes under it; the previous release
   stays resident until drained, which is what the existing binding names (`contracts.ts:12`).
4. Write the release `installed`, and the previous release `superseded`.

Step 1 and step 3 do not exist today (gap G11 in
[02-work-queue-definitions.md](02-work-queue-definitions.md)): a process loads its modules once
(`runtimeStartup.ts:75-97`), the registry refuses to replace a module (`moduleRegistry.ts:42-55`), and
definitions are admitted once (`agentWorkReadinessCycle.ts:122-131`). Until G11 exists, the fallback is
a restart of the Vector process after step 2, which is short but is downtime. The previous release's
code remains in memory until the process next restarts (**Inferred**: an imported ES module cannot be
unloaded).

Other processes: a host worker and a `--local` CLI process load modules when they start, so they pick
the new release up at their next start. Whether a long-running worker caches module code that would go
stale was not read (**Unverified**).

**`module.release-confirm`** (deterministic), for an `installed` release: the five checks of
`ModuleInstallationService.validate` (`PostgresModuleInstallationService.ts:144-155`) and `diagnose`
for each namespace; health and readiness; one read of a record of each of the module's types. Pass:
`active`. Fail: `module.release-rollback`.

### 3.5 Incompatible changes

`module.release-verify` reported `incompatible`. The installation service would refuse the release
without a plan that names who approved it, and the code says a plan is intent, not a bypass, and that
nothing yet applies a remediation to stored records.

- **`module.compat-plan`** (agentic, no tools). Context: the incompatibility list, the old and new
  schemas, counts and bounded examples of the records and edges that fail. Output: a classification
  (`additive-misreported`, `data-migration-needed`, `policy-reinterpretation`), a description of what
  would happen to existing data, a recommended option, and a draft plan text.
- **The decision is deterministic and conservative.**
  1. Default: mark the release `rejected` with the failing cases as evidence, so that
     `module.release-report` files a request in the module repository to make the release backward
     compatible. Nothing is asked of a person. The gap
     stays `requested`.
  2. When the module repository's follow-up work item states that compatibility is not possible (its
     request says so, per the release contract of section 1), raise a `human-question` with the agent's
     analysis: approve the plan (the answer's author becomes `approvedBy`), reject the release, or keep
     both by a new type name instead of a changed one.
  3. An agent never approves a plan. `approvedBy` is a person, because the plan is the one check that
     stands between an upgrade and silently reinterpreted data
     (`PostgresModuleInstallationService.ts:96-99`).
- A migration executor (work that rewrites stored records to the new schema) does not exist. Until it
  does, an approved plan means "accept that these records no longer validate". The question says so in
  those words.

### 3.6 Rollback

| Failure | What happens |
| --- | --- |
| Fetch or verification fails | Nothing was installed. The release is `rejected` |
| The installation transaction fails | The database rolls it back, for all namespaces at once |
| Building the next generation fails | Nothing was installed (it happens before step 2) |
| Confirmation fails after the swap | `module.release-rollback` |

**`module.release-rollback`** (deterministic): install the previous release again from its store
directory and its `module-release` record, in each namespace, and swap the generation back. Schema and
relationship-definition records are versioned, so this writes new versions with the previous content;
`module_source_revisions` keeps both steps. The release becomes `rolled-back`, the gap returns to
`requested`, and `module.release-report` files a request in the module repository with the failed check.

Two limits, stated plainly:

- Rolling back is itself an installation, so the compatibility checks apply in reverse. Records created
  under the new release between activation and rollback may not validate under the previous one. To
  keep that set empty, `intake.resume` does not run for a gap until the release that covers it is
  `active`, and confirmation follows installation immediately. If the reverse check still refuses, the
  rollback stops and raises a `human-question`; the new release stays installed and is marked
  `suspect`.
- Store directories are kept for the installed release, the one before it, and any release that leased
  work still refers to. Older directories are removed by `module.source-observe`'s scheduled pass.

The instance script's `rollback` (a previous image and its saved configuration) remains the operator's
tool for the runtime itself. It does not reinstall modules, and after this loop exists it must not be
pointed at an image that lacks the store mount.

## 4. Resume

`intake.gap-observe` runs when a `module-release` becomes `active`, and also when installation appends
journal changes for the schema and relationship-definition versions it wrote (G5), which covers an
installation made by hand. It checks which open gaps the namespace's vocabulary now covers and writes
them `covered`; while a release of the covering module is `installed` and not yet `active`, it writes
nothing. `intake.resume` then returns the held items to `normalized`, and they pass through
classification and the schema gate again ([04-vocabulary-gap.md](04-vocabulary-gap.md)).

## The definitions of this loop

| Definition | Kind | Trigger and state | Runs on | Writes |
| --- | --- | --- | --- | --- |
| `intake.gap-file` | D | `vocabulary-gap` in `planned` | host worker | gap `requested` with the work-item id |
| `module.source-create` | D | `vocabulary-gap` in `new-module-approved` | host worker | a repository, a `module-source`, gap `planned` |
| `module.source-observe` | D | schedule; `module-source` with `observeRequested` | host worker | `module-release` `detected`; gap request status |
| `module.release-fetch` | D | `module-release` in `detected` | host worker | `fetched` |
| `module.release-verify` | D | `module-release` in `fetched` | server control listener | `verified`, `incompatible` or `rejected` |
| `module.compat-plan` | A | `module-release` in `incompatible` | agent worker | `rejected` with a request to file, or `awaiting-answer` and a `human-question` |
| `module.release-install` | D | `module-release` in `verified` or `plan-approved` | server control listener | `installed` |
| `module.release-confirm` | D | `module-release` in `installed` | server control listener | `active`, or `confirm-failed` |
| `module.release-rollback` | D | `module-release` in `confirm-failed` | server control listener | `rolled-back`, or `suspect` and a `human-question` |
| `module.release-report` | D | `module-release` in `rejected` or `rolled-back` | host worker | `reported` with the work-item id, or a `human-question` |
| `intake.gap-observe` | D | `module-release` in `active`; schema or relationship-definition change; schedule | any | gap `covered` |
| `intake.resume` | D | `vocabulary-gap` in `covered` | any | items `normalized` |

How a queue worker presents `admin` authority to the control listener was not read (**Unverified**); it
is part of gap G12.

## Human gates that remain, and why

| Gate | Default | Can be removed by |
| --- | --- | --- |
| Creating a new module repository | `newModule: ask` | Setting `auto` (open question 4) |
| Approving a compatibility plan | Always a person | Not proposed for removal |
| A reverse-incompatible rollback | Always a person | Not proposed for removal |
| A request the acceptor escalates, or sdlc's own questions during delivery | sdlc's inbox | sdlc's process |
| Keeping an sdlc session running in each module repository | Outside this plan | Open question 3 |
