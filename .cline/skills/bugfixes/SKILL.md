---
name: bugfixes
description: Mandatory Vector bugfix delivery discipline - reproduce defects, design bounded repairs, validate regressions, and deliver sequential numbered commits with auditable evidence.
category: [workflow, quality, debugging]
tags: [bugfix, regression, reproduction, numbered-commits, verification, review, audit]
priority: 1.0
auto_load: false
auto_activate: false
metadata:
  importance: critical
  always_load: false
  relevance: Applies to bugfix requests tracked under `.docs/bugfixes/` and requires sequential design/implementation/test/commit delivery.
capabilities:
  - defect reproduction and characterization
  - bugfix dossier management
  - numbered commit planning
  - regression evidence
  - scoped corrective delivery
  - truthful blocker reporting
failure_modes:
  - fixing symptoms without characterizing the defect
  - closing a bugfix without regression evidence
  - combining unrelated repairs in one commit
  - implementing later steps before prerequisite commits are proven
  - hiding provider, infrastructure, or prerequisite blockers
  - leaving numbered commit structure only in conversation
---

# Vector Bugfix Delivery and Self-Audit Standard

Apply this skill whenever a request fixes, diagnoses, hardens, or documents a defect
tracked by `.docs/bugfixes/`. It supplements the mandatory `process` skill and does not
replace domain, testing, security, documentation, or Git skills.

## 1. Bugfix artifacts and ownership

Every non-trivial bugfix must have a long-lived bugfix record and a current-task dossier:

```text
.docs/bugfixes/B####/
  README.md                 # objective, defect, boundaries, steps, current status
  steps/*.md                # one document per independently deliverable step

.docs/current-task/
  todo.md                   # authoritative requirements, numbered commits, evidence
  notes.md                  # reproduction, decisions, failures, blockers, constraints
  review.md                 # architecture review, findings, completion gate
```

The bugfix README and step files describe the durable work. The current-task dossier
describes only the active request and is the authoritative record for its current
implementation and evidence. Link every requirement to its owning bugfix step and
long-lived project TODO where applicable.

## 1.1 Bugfix README status header

Every bugfix `README.md` must contain a canonical status header immediately below its
top-level title:

```markdown
## STATUS: <status>
```

The permitted status values are:

- `WRITTEN` — the bugfix record exists and the defect has been recorded;
- `DESIGNED` — the independently deliverable implementation steps have been added;
- `IN_PROGRESS` — implementation is underway or one or more planned steps remain;
- `IMPLEMENTATION_COMPLETED` — the planned implementation is complete, but required
  completion evidence is missing, blocked, or otherwise limited;
- `COMPLETED_EVIDENCE_DOCUMENTED` — implementation is complete and all required
  completion evidence is documented at the required evidence tier.

Update this header whenever the bugfix state changes. The detailed `## Status` or
`## Current status` section remains the place for evidence, limitations, blockers, and
history; it must agree with the canonical header. Do not use
`COMPLETED_EVIDENCE_DOCUMENTED` while a blocking or required outcome remains unproven
or blocked.

When adding or repairing a status header on an existing bugfix, inspect the README,
steps, current-task evidence, and Git history for the bugfix directory. Assign the
status from the repository's actual state, not from an isolated successful step or
commit message.

## 2. Bugfix intake before edits

Before changing code or documentation:

1. Read the bug report/request, the applicable bugfix README and step, current-task
   dossier, owning project TODO, relevant implementation, tests, decisions, and prior
   failure evidence.
2. Reproduce the defect when safely possible. If reproduction is unavailable, record
   the exact observed evidence, environment, command, expected result, actual result,
   and why reproduction is blocked.
3. Characterize the failure boundary: distinguish input/configuration, application,
   dependency/provider, persistence, transport, test-fixture, and infrastructure
   failures. Do not call a symptom a root cause without evidence.
4. Record each requested outcome in `.docs/current-task/todo.md` without weakening it.
   For every criterion record priority (`blocking`, `required`, or `optional`), status,
   implementation location, evidence tier, exact validation, and owning task.
5. Record explicit non-goals, dependencies, security/authority boundaries, and known
   limitations in `todo.md` and `notes.md`.
6. Create or refresh `review.md` and complete the requirements/architecture review
   before implementation.

Use only the process skill statuses: `planned`, `implemented-unproven`, `proven`,
`blocked`, and `deferred`. A bugfix is not closed while a blocking or required outcome
is unproven unless the user explicitly accepts a partial delivery.

## 3. Reproduction and regression evidence

- Capture the pre-fix failure with a named command, fixture, environment, log location,
  expected result, and actual result.
- Add or identify the narrowest regression check that fails before the fix and passes
  after it whenever the repository can safely support that proof.
- Test the defect boundary, not only the changed helper. Include positive, negative,
  rejection, state-preservation, cleanup, and security cases as applicable.
- Match evidence tier to the claim. Unit evidence cannot prove a requested fresh-process,
  persistence, routing, live-provider, teardown, security, or operator requirement.
- Preserve material failures and unavailable evidence in `notes.md`; do not replace a
  failing integration audit with a passing narrow test and do not delete failure logs.
- After every relevant implementation change, invalidate and rerun affected evidence.

### JSON tool-call and focused-agent regression boundary

- Treat JSON as the normative exchange format for Vector agent tool calls. Reproduce and
  validate tool arguments as serialized JSON against the selected tool's exact
  `requestSchema`/`inputSchema`; prose, positional strings, shorthand record labels, and
  partial objects are invalid inputs, not compatibility formats.
- The effective system prompt is part of the tool contract: it must include the relevant
  JSON Schema, or an exact bounded schema index, for each tool admitted to the loaded
  manifest. The prompt must not expose schemas for tools the agent cannot call, and the
  host must still perform independent schema and authority validation.
- Keep agents narrowly focused on one task with the smallest practical allowlisted tool
  set. When diagnosing a regression, inspect the selected manifest, prompt schema
  fragment, and fixture payload together; do not broaden tools or add a generalized
  fallback to bypass a contract failure.
- A schema/agent-contract change invalidates model-facing prompts, provider-free fake
  sessions, negative controls, and live-owner fixtures that construct the affected
  payload. Add the narrowest regression coverage for the canonical JSON shape and for
  malformed/out-of-scope rejection, preserving fail-closed behavior.

### Live-provider defect procedure

For a defect involving real-agent execution, configuration, or audit aggregation, split
the proof into four named boundaries: provider-free preflight, each independent live
owner, aggregate/evidence handoff, and teardown/absence. Reproduce the operator command
exactly, including the explicit `--allow-live-agents` opt-in and every owner-declared
`--run-live`/durable marker. Configuration presence alone is only setup evidence.

Use the repository SDK loader and manifest-declared environment allowlist. If the official
Cline CLI is used for diagnostics, prefer a per-run `--provider`/`--model`, isolated
`--data-dir`, `--json`, and bounded `--timeout`; do not use its persisted profile or
transcript as the Vector audit receipt. Never put credentials in a bugfix artifact.

Before closing the defect, prove that the aggregate passes a unique current-run redacted
receipt from every required owner, that live variables did not leak to provider-free or
unrelated owners, and that every disposable database/Git/namespace/evidence fixture is
absent afterward. Keep missing provider access or unavailable bounded sessions explicitly
`blocked`/`implemented-unproven`; do not replace them with mock output.

## 4. Numbered commit contract

Before implementation begins, write every planned commit in the `## Numbered commits`
or `## Planned commits` section of `.docs/current-task/todo.md`. Do not leave commit
boundaries only in conversational prose.

Each numbered commit must record:

- commit identifier in execution order (`C1`, `C2`, or the repository’s established
  equivalent);
- purpose and observable outcome;
- bugfix step(s) included;
- exact artifacts/files/components in scope;
- dependencies and ordering constraints;
- required tests, audits, inspections, and evidence tier;
- intended commit-message subject/body;
- status, updated from `planned` to `implemented-unproven` and then `proven` only after
  fresh validation and commit evidence.

Split commits when behavior, tests, documentation, or corrective work has an independent
review/proof boundary. Keep each commit small, coherent, reversible by ordinary Git
history, and free of unrelated cleanup. If the implementation changes a boundary,
dependency, validation requirement, or corrective item, update the numbered plan before
continuing.

## 5. Sequential bugfix loop

Process numbered commits strictly in order:

1. **Design:** Re-read the current commit row and all referenced material. Confirm
   prerequisites, affected boundaries, expected behavior, regression checks, and
   evidence limitations. Record the smallest repair design in `notes.md`.
2. **Implement:** Change only the artifacts owned by the current commit. Add or update
   focused tests and documentation required by the commit. Do not begin a dependent
   commit early.
3. **Test and inspect:** Run the exact current-commit checks, review the implementation,
   inspect staged and unstaged scope, run `git diff --check`, and correct defects. Mark
   affected rows `implemented-unproven` until all required checks pass.
4. **Commit:** Stage only the current commit’s files, inspect the staged diff and status,
   commit with the planned message, and verify the commit contains no unrelated changes.
5. **Record evidence:** Add the commit ID, commands, results, evidence tier, remaining
   limitations, and any unavailable proof to `.docs/current-task/todo.md`, `notes.md`,
   and the relevant bugfix step. Mark the commit `proven` only after this record is
   backed by fresh post-commit evidence.
6. **Continue:** Re-read the next numbered row and repeat the full design → implement →
   test → inspect → commit → evidence loop. If blocked, stop dependent work, record the
   blocker and owner, and leave the affected item `blocked` or `implemented-unproven`.

Do not ask for a new conversation merely because the bugfix has multiple commits. Iterate
through the numbered plan until every item is delivered, explicitly blocked, or deferred.

## 6. Security, authority, and scope emphases

- Never log, persist, commit, or place in a bugfix artifact raw credentials, API keys,
  private prompts, transcripts, sensitive context, or unbounded provider responses.
- Preserve existing authorization, lease, capability, persistence, cleanup, and evidence
  authority boundaries while repairing the defect. A bugfix must not widen authority as a
  side effect.
- Treat provider, SDK, network, database, filesystem, and container state as explicit
  dependencies. Do not simulate a missing dependency and do not promote a diagnostic
  result to functional success.
- Use isolated disposable fixtures for mutating integration/operator audits. Prove
  teardown and absence; teardown failure is a validation failure, not something to hide.
- Exclude unrelated working-tree changes from every commit. Never reset, clean, discard,
  rebase, push, or otherwise use destructive Git operations without explicit direction.

## 7. Completion and corrective-work gates

Before declaring a bugfix complete:

- the original defect is reproduced or its evidence is explicitly documented;
- each blocking/required criterion is `proven`, or the user explicitly accepted a
  partial result and every unresolved criterion is listed;
- regression checks pass after the final relevant change;
- all numbered commits are present in history, scoped, and recorded in the dossier;
- bugfix README/steps, current-task documents, project TODOs, and implementation claims
  agree with the evidence;
- security, authority, dependency, and teardown limitations are stated plainly;
- the final report separates changed work, passing validation, blockers, and next action.

If a check fails, create or update a separate corrective numbered item when the repair is
not part of the current commit’s intended scope. Diagnose the cause, make the smallest
fix, validate it, and create its own scoped commit before resuming the sequence.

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

After every ten completed items, run the repository's full audit suite to detect
regressions. Treat any failure as a separate corrective item: diagnose the cause,
implement the minimal fix, validate it, and create its own scoped commit before
resuming the list.

Normal Git inspection, staging, and commits that are part of the requested workflow do
not require separate user authorization. Before a commit, inspect status and both
staged and unstaged diffs, run `git diff --check`, and exclude unrelated changes.
Never push, pull, rebase, reset, clean, discard changes, or use other destructive Git
commands without explicit user direction or approval.

## 9. Bugfix final response

End every bugfix delivery report with separate sections for:

1. **Changed:** files, behavior, and numbered commits delivered;
2. **Validated:** exact commands/audits, results, and evidence tiers;
3. **Not proven or blocked:** unresolved criteria, owners, limitations, and next action.

Never describe a diagnostic improvement, partial repair, passing unit test, or committed
step as a fully fixed defect when the required regression or integration evidence is
missing.

## 10. Cline iterator handoff

When a bugfix is being delivered through the global `cline-iterate` CLI, persist the
complete launch prompt inside the bugfix directory before starting the run:

```text
.docs/bugfixes/B####/.cline-iterate/prompt.md
```

The prompt is a durable execution handoff, not conversational-only state. It must identify
the exact repository and bugfix directory, state the sequential implementation boundary,
include a `## Required reading` section naming every applicable skill and process document,
identify upstream and cross-repository dependencies, preserve unrelated worktree changes,
and require truthful blocker/evidence reporting. It must explicitly say whether preparation
commits are already complete and must not be repeated.

Run the iterator against the bugfix `steps/` directory in file mode so one independently
deliverable step file is processed per invocation. Do not run against the bugfix directory
itself, and do not use a directory regex for the step files:

```bash
cline-iterate /absolute/repository/.docs/bugfixes/B####/steps \
  --files \
  --workspace-root=/absolute/repository \
  --prompt-file=/absolute/repository/.docs/bugfixes/B####/.cline-iterate/prompt.md
```

The iterator injects the selected step path into each prompt and records it in the target
manifest. Use `--start-at` and `--end-at` for a bounded step range; a regex is optional and,
if used, applies to file names such as `--regex='^B####-\\d+-.*\\.md$'`. The prompt must tell
the agent to implement only the selected file, not the entire bugfix or sibling steps.

Use an explicit log directory when the repository default is unsuitable. Review the saved
transcript, manifest, status, diff, and commit after every target. A failed target must remain
failed in its manifest; do not use `--continue-on-error` when later bugfix work depends on the
failed target. Commit the prompt file with the applicable bugfix documentation change before
launching the iterator, and do not let the iterator modify its own prompt or logs.