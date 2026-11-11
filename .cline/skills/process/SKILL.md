---
name: process
description: Mandatory Vector task discipline - traceable requirements, auditable evidence, honest status, and completion gates.
category: [workflow, quality]
tags: [process, planning, verification, audit, review, completion]
priority: 1.0
auto_load: true
auto_activate: true
metadata:
  importance: critical
  always_load: true
  relevance: Applies to every repository request to prevent scope drift, unsupported completion claims, and stale status documentation.
capabilities:
  - requirement traceability
  - task dossier management
  - evidence-backed validation
  - review finding management
  - truthful completion reporting
failure_modes:
  - partial implementation reported as complete
  - required audit omitted
  - documentation claims ahead of evidence
  - unit proof substituted for requested integration proof
  - unresolved blocking work hidden by a passing narrow test
---

# Vector Task Process and Self-Audit Standard

Apply this skill to **every request**. It is a delivery-control protocol, not a
substitute for domain, testing, security, or Git skills.

## 1. Task dossier

For any non-trivial task (implementation, review, debugging, migration, a multi-file
documentation change, or any request with acceptance criteria), create or refresh:

```text
.docs/current-task/
  todo.md       # authoritative requirement and evidence ledger
  notes.md      # decisions, discoveries, failed attempts, and constraints
  review.md     # completion gate and review-finding register
```

These files describe the current request only. They do not replace a long-lived
roadmap; every relevant row must link to its owner in `.docs/workflows/`,
`.docs/core/`, or another project TODO.

For a trivial read-only answer, a dossier is optional. Do not claim implementation,
validation, or task completion unless the appropriate evidence is available.

## 2. Intake: create a testable contract before edits

Before modifying files:

1. Read the request, applicable approved plan, relevant code, and applicable project
   TODO/status documents.
2. Record each requested outcome in `todo.md` without weakening it through paraphrase.
3. For every criterion, record: priority (`blocking`, `required`, or `optional`),
   status, expected implementation location, evidence tier, exact validation command
   or review method, and owning long-lived task.
4. Record explicit non-goals and dependencies. Ask the user when a requirement is
   ambiguous or cannot be verified safely.
5. Create `review.md` and check that the requirements/architecture review occurred.

Use only these statuses:

| Status | Meaning |
| --- | --- |
| `planned` | Not implemented. |
| `implemented-unproven` | Code/docs changed but required evidence has not passed. |
| `proven` | Required evidence passed after the final relevant change. |
| `blocked` | Cannot proceed; state the blocker and owner. |
| `deferred` | Explicitly postponed by the user/project plan; never silently defer. |

## 3. Evidence rules

- Every completion claim needs a named evidence entry: command, inspection, or review
  result, date/phase, outcome, and evidence tier (`unit`, `integration`, `CLI audit`,
  `manual inspection`, or `documentation review`).
- A lower tier cannot prove a criterion requiring a higher tier. Unit tests do not
  prove a requested fresh-process, persistence, routing, security, or operator audit.
- Passing an unrelated audit does not prove omitted invariants. Retain material
  non-goals as `planned` or `implemented-unproven` in the ledger.
- Any relevant code, test, configuration, or documentation edit invalidates affected
  evidence until it is rerun/re-reviewed. Update the row accordingly.
- Failed commands and unexpected review findings go in `notes.md` and reopen affected
  criteria as `blocked` or `implemented-unproven`.

### JSON tool-call and focused-agent contract

- JSON is Vector's normative data-exchange format for agent tool calls. Tool arguments
  must be serialized JSON values that validate against the exact request schema of the
  selected tool; prose instructions, positional strings, shorthand references, and
  schema-incomplete objects are not alternate encodings.
- The effective system prompt for a loaded agent must include the relevant JSON Schema
  (or an exact bounded schema index containing the same request shape and constraints)
  for every tool the agent is allowed to use. Expose schemas only for the manifest-
  admitted tools; never provide a generalized catalog that encourages tool discovery
  outside the task boundary. The host remains authoritative and validates every call.
- Prefer small, single-purpose agents with the minimum tool set needed for the current
  task. A focused agent should receive bounded context, explicit allowed operations, and
  their schemas rather than broad read/write/search/dispatch capabilities. Do not add a
  fallback tool or accept a less precise payload merely to make a generalized agent
  converge.
- When a schema changes, update every model-facing prompt fragment, manifest fixture,
  fake/provider-free owner, and negative control that constructs the corresponding JSON
  input. A stale fixture is a contract regression; do not weaken the schema or add a
  string compatibility path to hide it.

## 3.2 Live-agent configuration and operator evidence

When a requested criterion requires a real provider/model session, treat configuration,
execution, evidence handoff, and teardown as one operator proof boundary. Configuration
presence is never live evidence.

### Choose the correct configuration path

- The repository audit path is the authoritative path for evidence. Use the manifest-
  declared owner scripts through the focused npm commands or the aggregate wrapper; do
  not substitute an interactive Cline session, the hello-world prototype, or a raw CLI
  transcript for a required audit owner.
- For one-off Cline CLI diagnostics, the official CLI supports `cline auth`, per-run
  `--provider`/`--model`, isolated `--data-dir`, headless `--json`, and `--timeout`.
  Use an isolated data directory for automation and never treat persisted CLI history or
  a CLI response as Vector evidence. See the official overview:
  `https://docs.cline.bot/cline-cli/overview`.
- For live Vector audit owners, use `automation/lib/sdk_loader.js`'s explicit resolver.
  It requires only shared `CLINE_PROVIDER` and `CLINE_API_KEY`; each owner script declares
  its own checked-in model constant. Legacy P8/P9 role names, `CLINE_MODEL`, provider-ID
  aliases, provider-specific keys, and persisted profiles cannot satisfy explicit live
  evidence. Do not invent additional names or put credentials in `.env.example`, manifests,
  receipts, logs, or dossiers.
- `scripts/configure_cline_env.sh` is source-only convenience setup. Source it in the
  current shell (`. scripts/configure_cline_env.sh`) or inject an approved ephemeral
  environment; never execute it as a child, print its key, or copy the key into a tracked
  file. Confirm only redacted provider/model identity and configuration booleans.

### Execute in an auditable order

1. Obtain explicit operator authorization for provider, model, network/cost budget, and
   bounded duration. Run a provider-free preflight first.
2. Verify required credentials without echoing values. Run each independent live owner
   directly with its documented live flags and durable marker before the aggregate. The
   focused commands must use a fresh fixture and the same loader/owner contract as the
   aggregate.
3. Run `npm run audit:log-all --allow-live-agents --strict` only after focused owners
   are ready. The flag is the sole opt-in; default `npm run audit:log-all --strict` must
   remain provider-free. The aggregate assigns only manifest-declared live arguments and
   environment names to each live owner and strips live variables from other children.
4. Validate the current-run redacted receipt ledger. Child processes must write receipts
   through the repository evidence helper; they cannot satisfy a parent gate by mutating
   the parent's environment. Reject stale, synthetic, cross-owner, provider-free, or
   credential-bearing receipts.
5. Verify database, Git/worktree, namespace, telemetry, evidence-file, and wrapper
   teardown/absence. A teardown failure is an audit failure even when the model response
   or functional assertions passed.

Use safe output such as run ID, owner ID, provider/model identity, configuration-present
booleans, receipt status, fixture IDs, and absence booleans. Never retain API keys, raw
prompts, unrestricted transcripts, response bodies, database passwords, or lease/tool
capabilities.

### Fail-closed transition rule

Missing configuration, provider refusal, timeout, owner isolation error, missing/current-
run receipt failure, authority-negative failure, or teardown failure is `BLOCKED` or
`NOT PROVEN`, not `PASS`. A live-required promotion gate may continue only after every
required owner has independently passed and the fresh aggregate has zero failures and
zero blocks. Record the exact blocker, owner, recovery attempts, impact, and next action;
never fabricate a receipt or open the successor from a configuration check alone.

## 4. Phase checkpoints

### Before implementation

Re-read `.docs/current-task/todo.md` and `review.md`; confirm the change plan maps to
every criterion. Do not begin a broad change on an unexamined architecture.

### After implementation and before validation

Update each changed criterion to `implemented-unproven`, record modified files, and
add/adjust tests and audits required by its evidence tier. Inspect the diff for
unrequested scope and for documentation that overstates implementation.

NOTE: PostgreSQL-backed audits require a fresh disposable Docker fixture. The `.env`
file supplies only the container's `VDB_POSTGRES_*` values; application/audit
connection values are passed explicitly as CLI arguments.

## 3.1 Docker-backed PostgreSQL testing

For every PostgreSQL-backed validation, start an isolated disposable container rather
than modifying a shared database or reusing an unknown container.
The repository image is `vector-postgres:pg17-age-1.6.0-pgvector-0.8.2`, built from
`docker/postgres/Dockerfile`; its init script creates the configured application and
test databases and enables the required `vector` and `age` extensions.

Required procedure:

1. Source the repository `.env` without printing secrets, for container startup only:
   `set -a; . ./.env; set +a`.
2. Allocate a unique container name, host port, and host data directory under `/tmp`
   for the current validation run. Do not stop, remove, or alter an existing shared
   container or named volume.
3. Bind-mount the unique `/tmp` directory to `/var/lib/postgresql/data` and mount the
   repository initdb directory read-only. Start the container with the `VDB_POSTGRES_*`
   values from `.env`, map the unique host port to container port 5432, and wait for
   `pg_isready`.
4. Build one explicit connection argument array and use it for every host-side database
   command. Do not use `VDB_DB_*` or PostgreSQL JSON configuration files:
   `DB_ARGS=(--db-host 127.0.0.1 --db-port "$PORT" --db-name "$VDB_TEST_DATABASE" --db-user "$VDB_POSTGRES_USER" --db-password "$VDB_POSTGRES_PASSWORD" --no-db-ssl)`.
5. Run database preparation before any database-backed audit:
   `npm run prepare:test-db -- "${DB_ARGS[@]}"`.
   Then run the appropriate focused script(s), for example
   `node scripts/test/<audit>_test.js --strict "${DB_ARGS[@]}"`, or run the canonical
   aggregate `npm run audit:log-all --strict`. Record the exact container, mount,
   preparation, audit, and cleanup evidence in the current-task ledger.
6. Install a shell `trap` before starting the container. At the end, manually remove
   the dedicated container and recursively remove the unique `/tmp` directory even
   when the container used `--rm`; cleanup/absence is evidence, not an assumption.
7. Verify the container and `/tmp` directory are absent. A failed cleanup is a failed
   operator validation and must remain documented as such.

Reference cleanup shape:

```bash
cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  rm -rf -- "$DATA_DIR"
}
trap cleanup EXIT INT TERM
```

Never place passwords in committed scripts, logs, command output, or dossier prose.

### Always-on completed Cline conversation diagnostics

Every live Cline/SDK owner must create a private, root-contained JSONL conversation artifact
before provider session creation and close it on success, rejection/retry, timeout, abort, and
failure. The artifact must retain completed model messages, model tool-call arguments, host tool
responses, usage, lifecycle, and terminal errors. It must omit streaming `chunk`, `content_start`,
and `content_update` events; use the completed-message filtering precedent in
`automation/lib/orchestrator/role_event_logger.js` and `automation/lib/session_runner.js`.

This private diagnostic artifact is separate from promotion-safe redacted event logs and
allowlisted evidence receipts. It must retain the complete non-streaming prompt/proposal/message
content needed to reconstruct agent behavior, without preview truncation or content omission. It
must always redact API keys, database passwords, bearer tokens, authorization headers, and
equivalent secrets, enforce only structural filesystem/serialization safety, and write a
metadata/digest sidecar. Tool-call logging is incomplete unless the corresponding tool response
is also persisted. Do not make this diagnostic capture conditional on a verbose flag.

### During review or recovery

Re-read the dossier and original request. Add a stable review-finding ID to
`review.md` with severity, source, affected criterion IDs, disposition, and required
revalidation evidence. A finding cannot be hidden in prose or treated as resolved by
an unrelated passing command.

### Before completion

Perform this gate after the **last** change:

- [ ] Re-read the original request/approved plan and `.docs/current-task/todo.md`.
- [ ] Every blocking/required criterion is `proven`, or the user explicitly accepts a
      partial delivery and each unresolved criterion is listed in the response.
- [ ] Each `proven` criterion has fresh named evidence at the required tier.
- [ ] All material failed checks, review findings, assumptions, and deferred work are
      documented with owners; none is described as complete.
- [ ] Final diff impact (code, tests, audits, docs, configuration) has corresponding
      validation/review coverage.
- [ ] Long-lived project TODOs and current-task dossier agree.
- [ ] Final report distinguishes delivered work, validation passed, and remaining gaps.

Do **not** call task completion for a task with an unchecked blocking/required
criterion. If reporting a partial implementation, say so plainly and retain the
unfinished checklist items.

## 5. Templates

Create these files from the templates below when starting a qualifying task.

### `todo.md`

```markdown
# Current Task — <short title>

## Contract
- **Objective:**
- **Scope / constraints:**
- **Non-goals:**
- **Owning project tasks:**

## Requirement and evidence ledger
| ID | Priority | Requirement | Status | Implementation | Required evidence | Latest evidence |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | blocking | Exact request requirement | planned | — | CLI audit | — |

## Not proven / blockers
- None yet.

## Planned commits

Record every commit expected for this task before implementation begins. Keep this
section synchronized with the numbered implementation plan as scope changes. Each
entry must describe the purpose of the commit, the plan steps and artifacts it owns,
its dependencies, the validation required before commit, and the intended commit
message. Split commits when independently reviewable behavior or corrective work
requires a separate proof boundary.

Commit messages MUST be prefixed with a unique identifier, if present, such as P9-62.3: <short-description>

| Commit | Purpose / outcome | Plan steps | Artifacts / scope | Dependencies | Required validation | Intended message | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C1 | <why this commit exists and what observable result it delivers> | 1-2 | <files/components> | <none or prior commit/requirement> | <named checks/review> | `<subject>` | planned |

## Git commit commands

git commit -a -m "<subject: max 50 chars>
<empty line>
<body: each line max 80 chars>
<body: describes WHY we need this change>
<body: describes patterns used, docs referenced>
<body: describes descisions consulted or created>
<body: describes invariants consulted or created>"
```

### `notes.md`

```markdown
# Current Task Notes

## Decisions and discoveries
- **<timestamp/phase> — <criterion ID>:** Observation; decision; consequence.

## Failed checks and recovery
- **<timestamp/phase> — <criterion ID>:** Command/finding; result; impact; next action.
```

### `review.md`

```markdown
# Current Task Review Gate

## Checkpoints
- [ ] Intake: original request and owner tasks captured in `todo.md`.
- [ ] Architecture: relevant code and constraints inspected before edits.
- [ ] Implementation: changed criteria marked `implemented-unproven`; diff scope reviewed.
- [ ] Evidence: required validation tiers completed after final changes.
- [ ] Completion: every blocking/required criterion is `proven` or explicitly accepted as partial.
- [ ] Documentation: implementation claims match evidence and owner TODOs.
- [ ] Review: Review changes and unit tests to ensure all requirements and repository conventions met. Compare against the original request to ensure solution completeness.

## Findings
| ID | Severity | Source | Affected criteria | Disposition | Revalidation evidence |
| --- | --- | --- | --- | --- | --- |
```

## 6. Final response standard

State separately:

1. what changed;
2. exact validations that passed;
3. any criteria not proven, blocked, or deferred and their next action.

Never turn a partial implementation into a completed task by omitting the third
section.

## 7. Enriching todo lists

Apply these practices when enriching/batch planning any todo list, checklist, backlog, issue plan, or delivery
ledger. They are intentionally independent of a particular directory, file name, or
tracking system.

1. **Establish the item contract.** For each item, capture the intended outcome,
   scope, dependencies, non-goals, owner/source when known, and the evidence required
   to call it complete. Split compound items until a reviewer can determine completion
   from a single observable result.
2. **Order by prerequisites and proof.** Put discovery/design and test planning before
   production changes; put shared contracts and deterministic domain behavior before
   transport, integration, or operational work. Express implementation batches where a
   group must be delivered and validated together.
3. **Make each item actionable.** Name the affected component or artifact, the planned
   change, and the focused verification. For tests, state the behavior/invariant and
   expected assertions; distinguish unit, integration, persistence, security, manual,
   and operational evidence instead of treating them as interchangeable.
4. **Update status truthfully and promptly.** Mark an item implemented but unproven
   immediately after the change, and mark it proven only after fresh named evidence
   passes. A later relevant edit invalidates prior evidence. Record failed checks and
   reopen the affected item rather than silently continuing.
5. **Keep dependencies visible.** A blocked item names its blocker, impact, and next
   action. A deferred item needs explicit project/user agreement and an owner. Do not
   reorder around unresolved prerequisites in a way that creates unsupported completion
   claims.
6. **Close with a coverage review.** Re-read the original request and every item;
   ensure required items are proven or explicitly accepted as partial; verify every
   changed artifact has appropriate review/validation; and report delivered work,
   evidence, and remaining gaps separately.

## 8. Implementing todo list items

When asked to implement an existing todo list, complete its items sequentially in the
same conversation unless the user explicitly changes scope.

For each todo item:

1. Read the item and the documentation, code, tests, decisions, and findings it
   references. Inspect the affected implementation and identify any missing
   prerequisite, dependency, or material ambiguity before changing code.
2. Determine the intended behavior and prepare the smallest appropriate implementation
   design. Identify the focused unit, audit, integration, end-to-end, or manual tests
   needed to prove the change. State tier limitations rather than allowing a
   lower-tier check to stand in for unavailable evidence.
3. Write a small, numbered commit plan for the item as part of the `.docs/current-task` task dossier. Each commit must name the
   affected artifact or component, cite the relevant documentation or decision where
   applicable, describe the code change to be made, and include the test or review
   needed to verify it. This includes refreshing `.docs/current-task/*` documents.
4. Before implementation, map the numbered plan into explicit planned commits and record
   every commit in `.docs/current-task/todo.md`. For each commit, record its purpose and
   observable outcome, the plan steps it contains, affected files/components,
   dependencies or ordering constraints, the exact validation required before commit,
   and the intended commit-message subject/body. The commit plan is part of the task
   contract: update it whenever implementation changes a commit boundary, adds a
   corrective commit, or moves work between commits. Do not leave commit structure only
   in conversational prose.
5. Implement the numbered steps directly in the affected code, configuration,
   documentation, tests, or other repository artifacts. Keep the change scoped to the
   current item and update or add tests alongside the implementation where appropriate.
   Do not write tests for very simple changes, including logging or documentation changes.
6. Run the item-specific checks, inspect the resulting implementation and scoped diff,
   correct any defects, and commit the completed item. A normal scoped commit does not
   require separate user authorization; do not include unrelated changes.
7. Record the commit and validation evidence in the item, including the checks run,
   their results, and any unavailable evidence or remaining limitation. Then continue
   to the next item. Do not recommend a new conversation, task, or context merely
   because the list has multiple items; iterate until all items are implemented and
   fully tested or are explicitly blocked or deferred.

When the request is an ordered multi-step phase, the agent's task is to continue
through the complete phase and its terminal step, not to stop after intake, dossier
creation, a single item, or an ordinary commit. Stop only for a genuine blocking
condition or an explicitly approved deferral, and record that disposition with its
owner, impact, recovery attempts, and next action.

After every ten completed items, run the repository's full audit suite to detect
regressions. Treat any failure as a separate corrective item: diagnose the cause,
implement the minimal fix, validate it, and create its own scoped commit before
resuming the list.

Normal Git inspection, staging, and commits that are part of the requested workflow do
not require separate user authorization. Before a commit, inspect status and both
staged and unstaged diffs, run `git diff --check`, and exclude unrelated changes.
Never push, pull, rebase, reset, clean, discard changes, or use other destructive Git
commands without explicit user direction or approval.

## 9. Module database boundary

A trusted domain module (anything under `modules/`) may contribute schemas, relationship
definitions, commands, validators, applicability providers, and audit providers through
its `vdbDomainModule` export. A module **never** owns, requires, or ships its own
PostgreSQL DDL/migration, and loading or installing a module must never change the
database schema:

- Only `src/core/storage/postgres/migrationInventory.ts` and its numbered files under
  `src/core/storage/postgres/sql/` may create or alter tables/indexes/constraints. A
  module directory must contain no `.sql` file and no code path that issues `CREATE
  TABLE`, `ALTER TABLE`, or similar DDL.
- A module's domain records/relationships persist through the existing generic
  `logical_records`/`record_versions`/`relationship_assertions` tables and generic
  services (`RecordService`, `RelationshipAssertionService`, `MutationPlanService`,
  etc.). Domain-specific identity uniqueness that generic logical IDs cannot express
  (for example a content digest, an external run ID, or a Git OID) is enforced by a
  module-owned validator/service performing a read-then-conditional-write against those
  generic tables — never by a bespoke table named for the module or its domain vocabulary
  (see `.docs/workflows/sdlc/phases/02/persistence.md`'s "generic module-owned identity
  projection contract" note; that contract, if ever introduced, is a generic core
  capability offered to every module, not a module-authored migration).
- This preserves Phase 1's runtime model: a module is verified and imported after the
  database is already migrated and the CLI process is already running (see
  `TrustedModuleRuntimeLoader`); a module install/upgrade/reload/uninstall must be safe to
  perform against a already-provisioned database with zero additional operator DDL step,
  and rolling back to a prior module version must never require a schema rollback.
- If a genuinely new generic capability is required to support a module's use case
  (batching, indexing, a new generic table), that capability is designed and delivered as
  a core, domain-neutral, numbered migration under `src/core/storage/postgres/sql/`
  usable by any module — not as module-private DDL — and is reviewed as a core storage
  change with its own migration-inventory/backward-compatibility evidence, independent of
  any one module's release.
