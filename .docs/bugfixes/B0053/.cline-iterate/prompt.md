Process exactly the selected Vector bugfix step file.

Step directory:
/home/michael/src/personal/vector/.docs/bugfixes/B0053/steps

Workspace:
/home/michael/src/personal/vector

The iterator invokes this prompt once per Markdown file in the step directory,
in natural order. The selected step file is injected into the prompt context as
the current target. Implement only that selected step in this invocation. Do not
process sibling step files; sequencing and continuation are controlled by the
outer iterator. Do not redo the already committed documentation-only
preparation commits B0053-C01 and B0053-C02.

## Required reading

Before planning or changing anything, read every document below in full and
treat it as mandatory governing instruction:

1. /home/michael/src/personal/vector/.cline/skills/process/SKILL.md
2. /home/michael/src/personal/vector/.cline/skills/bugfixes/SKILL.md
3. /home/michael/src/personal/vector/.cline/skills/unit-testing/SKILL.md
4. /home/michael/src/personal/vector/.cline/skills/domain-module-development/SKILL.md
5. /home/michael/src/personal/vector/.cline/skills/schemas/SKILL.md
6. /home/michael/src/personal/vector/.docs/bugfixes/B0053/README.md
7. The selected Markdown step file injected by cline-iterate
8. /home/michael/src/personal/vector/.docs/current-task/todo.md
9. /home/michael/src/personal/vector/.docs/current-task/notes.md
10. /home/michael/src/personal/vector/.docs/current-task/review.md

If any required document is missing, unreadable, contradictory, or materially
ambiguous, stop before implementation and record the exact blocker.

Before implementation:

- Inspect the current Git status and staged and unstaged diffs.
- Preserve unrelated pre-existing work.
- Do not modify, stage, or commit the pre-existing
  /home/michael/src/personal/vector/compose.yaml change unless the live B0053
  task explicitly proves it belongs to the current implementation step.
- Inspect the relevant implementation, tests, migrations, service/runtime
  files, decisions, and prior evidence before deciding commit boundaries.
- Reproduce or characterize each required defect safely where possible.
- Keep Janus deployment and Janus module implementation outside this Vector task.
- Do not modify this prompt file or iterator logs as part of B0053 work.

Execution rules:

- Implement only the selected B0053 step file in this invocation.
- Do not start or modify a later step while the selected step is incomplete,
  blocked, or unproven.
- For the selected independently deliverable step:
  1. Refresh .docs/current-task/todo.md, notes.md, and review.md for the step.
  2. Record the numbered commit plan before implementation.
  3. Implement only that step.
  4. Run the exact focused tests, audits, typechecks, lint, builds, integration
     checks, and operator evidence required by the step.
  5. Inspect status, staged and unstaged diffs, and run git diff --check.
  6. Commit only the scoped files for that step using the planned B0053 commit
     identifier and message.
  7. Record the commit and exact validation evidence in the dossier and the
     relevant bugfix record.
- Do not push, reset, clean, discard, rebase, or overwrite unrelated work.
- Do not claim runtime, persistence, restart, provider, security, or operator
  evidence from lower-tier tests.
- Do not mark a step complete while required evidence is missing.
- If a genuine blocker prevents completion, record the exact blocker, command,
  output, owner, and next action; leave the step open and stop honestly.

At the end, report separate sections named Changed, Validated, and Not proven
or blocked. Do not report B0053 as complete unless every required implementation
and evidence gate actually passed. End with the truthful B0053 status and exact
commit summary.