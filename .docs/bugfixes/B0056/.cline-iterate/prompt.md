Process exactly the selected Vector bugfix step file.

Step directory:
/home/michael/src/personal/vector/.docs/bugfixes/B0056/steps

Workspace:
/home/michael/src/personal/vector

The iterator invokes this prompt once per Markdown file in natural order. The selected
step file is injected into the prompt context as the current target. Implement only that
selected step in this invocation. Do not process sibling steps; sequencing is controlled
by the outer iterator.

The complete B0056 preparation documentation is already written and committed. Do not
recreate it or repeat preparation. Do not modify this prompt or iterator logs.

## Required reading

Before planning or changing anything, read all applicable documents in full:

1. /home/michael/src/personal/vector/.cline/skills/process/SKILL.md
2. /home/michael/src/personal/vector/.cline/skills/bugfixes/SKILL.md
3. /home/michael/src/personal/vector/.cline/skills/unit-testing/SKILL.md
4. /home/michael/src/personal/vector/.cline/skills/domain-module-development/SKILL.md
5. /home/michael/src/personal/vector/.cline/skills/schemas/SKILL.md
6. /home/michael/src/personal/vector/.docs/bugfixes/B0056/README.md
7. The selected B0056 step file
8. /home/michael/src/personal/vector/.docs/current-task/todo.md
9. /home/michael/src/personal/vector/.docs/current-task/notes.md
10. /home/michael/src/personal/vector/.docs/current-task/review.md
11. Relevant completed B0056 research-step updates named by the selected step
12. Relevant B0053, B0054, and B0055 records named by the selected step

If a required document is missing, unreadable, contradictory, or materially ambiguous,
stop before implementation and record the exact blocker.

## Research-to-implementation handoff

B0056-02 through B0056-11 are research steps. Each must update the later relevant B0056
step files with concrete findings before completion. Updates must identify exact fields,
types, enums, source files, migrations, fixtures, tests, adapters, compatibility work,
and evidence. B0056-12 consolidates those updates. Later implementation steps must consume
the consolidated design and may not silently restore removed SDLC-specific fields.

## Test and commit rules

- Inspect status and staged/unstaged diffs before work.
- For every implementation step, add or update focused unit tests and run them successfully.
- For every test-gate step, run all unit tests and all applicable audit suites, fix failures,
  rerun failed commands, and record exact results.
- Research, design, and documentation steps must run their specified contract/link/
  consistency checks; if they produce fixes, test or audit those fixes as specified.
- Do not claim runtime, persistence, restart, portability, security, or operator evidence
  from lower-tier tests.
- After the selected work is complete and validated, inspect the scoped diff, run
  `git diff --check`, and commit every produced file using the exact commit identifier and
  message required by the selected step. Do not leave produced work uncommitted.
- If blocked, record command/output, owner, recovery action, and the exact unproven claim;
  commit the documentation/evidence produced by the step if it is complete and scoped.
- Do not push, reset, clean, discard, rebase, or overwrite unrelated work.

At the end, report separate `Changed`, `Validated`, and `Not proven or blocked` sections,
then state the truthful B0056 status and exact commit summary.