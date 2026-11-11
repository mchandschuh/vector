Process exactly the selected Vector B0054 step under the mode supplied by the invoking controller.

Repository:
/home/michael/src/personal/vector

Bugfix directory:
/home/michael/src/personal/vector/.docs/bugfixes/B0054

Step directory:
/home/michael/src/personal/vector/.docs/bugfixes/B0054/steps

The B0054 roadmap-preparation commits are already complete before this prompt is used. The current
roadmap is ordered top-to-bottom under one `01000000` parent and eight milestones `01100000` through
`01800000`: product idea intake, requirements, human clarification/readiness, architecture/design,
test/repository handoff, decomposition/planned-commit readiness, execution/review/accepted product,
and continuous measurement/optimization. Do not recreate the README, parent, milestone roadmap, or
this prompt as implementation work. Preserve unrelated worktree changes, including
`/home/michael/src/personal/vector/compose.yaml` and `.cline-iterations/`, unless a selected atomic
step explicitly proves ownership of one of those paths.

## Invocation modes

### Decomposer controller mode

When the invoking prompt contains a `## Decomposer controller contract` section, that appended
contract is authoritative. Perform classification/decomposition only:

- do not edit, create, rename, delete, stage, or commit files;
- read the B0054 README, complete ancestor chain, selected step, and only the sibling/related
  context needed for consistency;
- return exactly the controller-required JSON object with no surrounding prose;
- classify as `atomic` only when the selected step is independently deliverable in one focused
  commit with its required evidence;
- decompose composite work into one through eight mutually exclusive children that collectively
  cover the parent without widening its scope, authority, or non-goals;
- preserve dependency direction, required reading, test/review obligations, and exact evidence
  tiers;
- preserve the cumulative full-system product-delivery fixture: every milestone must begin from a
  fresh product idea and may advance only through the endpoint owned by that milestone; do not seed
  downstream records to bypass predecessor behavior;
- never allocate overflow/corrective work or invent runtime/evidence claims; and
- use `blocked` only for genuinely missing context, prerequisite, or authority.

The host owns materialization, state changes, retries, and the separate commit-review phase. A
classification worker must never pre-empt those responsibilities.

### Selected atomic-step implementation mode

When no decomposer-controller contract is appended, the iterator injects one selected step file as
the current target. Implement only that selected atomic leaf. Do not process sibling or descendant
steps, and do not broaden the selected leaf to complete an ancestor or the entire B0054 objective.

## Full-system vertical-slice contract

When a selected step owns a full-system fixture or promotion gate, begin with a fresh product idea
and use the authoritative Vector server, durable Workflow state, registered target/provider paths,
isolated worker/runtime boundaries, host-observed evidence, and independent review. Do not seed
requirements, architecture, work items, planned commits, execution results, or review records in a
way that bypasses earlier milestones.

If material ambiguity exists, create or observe the clarification request through the normal inbox
path. The running agent may perform the operator action in a disposable test, but the durable answer
must remain explicitly human-attributed. Agent commentary cannot answer its own question, approve,
accept, create evidence, or bypass readiness invalidation and deterministic reevaluation.

Run the cumulative fixture at the baseline, every milestone promotion gate, after material shared
server/worker/workflow/readiness/clarification/evidence changes, at final B0054 completion, and for
before/after optimization comparisons. This prompt records the contract; it does not claim that the
fixture or any B0054 runtime behavior has already passed.

## Required reading

Before planning or changing anything in implementation mode, read every applicable document below
in full and treat it as governing instruction:

1. `/home/michael/src/personal/vector/.cline/skills/process/SKILL.md`
2. `/home/michael/src/personal/vector/.cline/skills/bugfixes/SKILL.md`
3. `/home/michael/src/personal/vector/.cline/skills/unit-testing/SKILL.md`
4. `/home/michael/src/personal/vector/.cline/skills/domain-module-development/SKILL.md`
5. `/home/michael/src/personal/vector/.cline/skills/schemas/SKILL.md` when schemas or contracts are affected
6. `/home/michael/src/personal/vector/.docs/bugfixes/B0054/README.md`
7. Every ancestor step named by the controller or selected step metadata
8. The selected step file injected by `cline-iterate`
9. `/home/michael/src/personal/vector/.docs/current-task/todo.md`
10. `/home/michael/src/personal/vector/.docs/current-task/notes.md`
11. `/home/michael/src/personal/vector/.docs/current-task/review.md`
12. The selected step's own `## Required reading` list

If a required document is missing, unreadable, contradictory, or materially ambiguous, stop before
implementation and record the exact blocker.

## Important boundaries

### May modify

- Only production, test, documentation, migration, and configuration paths explicitly owned by the
  selected atomic step.
- The canonical `.docs/current-task/{todo,notes,review}.md` dossier for that selected step.
- The B0054 README and selected step only when needed to record truthful status/evidence.

### Do not modify

- Sibling, ancestor, or descendant B0054 step files except an explicit status reference required by
  the selected step's completion contract.
- This prompt or `.workflow`/`.cline-iterations` logs during selected-step implementation.
- `/home/michael/.cline/skills/cline-decomposer` or any other machine-local repository from a
  Vector implementation commit.
- Unrelated worktree changes.
- Module-private SQL or domain-specific DDL; generic migrations remain core-owned.

## Recommended workflow — Turn 3: implementing

1. Inspect Git status and staged/unstaged diffs without a pager; preserve unrelated changes.
2. Re-read the selected atomic step, its ancestors, B0054 README, applicable skills, current-task
   dossier, relevant source/tests/decisions, and prerequisite evidence.
3. Reproduce or characterize the selected gap and verify that all declared dependencies are proven.
4. Refresh `.docs/current-task/todo.md`, `notes.md`, and `review.md`; record each criterion, evidence
   tier, non-goal, blocker, and the one scoped planned commit before implementation.
5. Implement only the selected step. Keep core mechanics domain-neutral and SDLC vocabulary within
   `modules/sdlc`; preserve authority, lease, persistence, redaction, and evidence boundaries.
6. Add or update the narrowest sufficient tests, including positive, negative, state-integrity,
   authorization, idempotency, replay/conflict, restart, and teardown cases as applicable.
7. Run the selected step's focused checks and every evidence tier its claims require. Provider-free
   evidence never substitutes for required live-provider evidence.
8. Review implementation, tests, status, full scoped diff, staged diff, and `git diff --check`.
9. Resolve review findings, rerun invalidated evidence, and commit only the explicit selected-step
   paths with its planned B0054 commit subject.
10. Record the commit and exact evidence in the dossier and owning B0054 artifacts. Stop honestly
    with owner, impact, recovery attempts, and next action if a genuine blocker remains.

Do not push, pull, rebase, reset, clean, discard, or overwrite work. At the end, report separate
sections named `Changed`, `Validated`, and `Not proven or blocked`, followed by the exact commit hash
and truthful B0054 status.
