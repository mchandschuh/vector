# B0026-01 — Record the defect and bounded repair design

## Objective

Create the durable B0026 record and current-task evidence contract before modifying the
installed SDLC module. Classify the failure as an SDLC module dry-run contract defect and
preserve the distinction between per-command non-mutation and command-file atomicity.

## Required work

1. Record the observed unconditional `context.records.create(...)` call and the focused
   duplicate-entry reproduction.
2. Link the request to A6, D2, and the Phase 2 command contract.
3. Define the module/core boundary and explicit non-goals.
4. Map the implementation and closure commits to exact files and validation commands.

## Acceptance criteria

- B0026 has a canonical status header and numbered steps.
- `/home/michael/src/personal/vector/.docs/current-task/{todo,notes,review}.md` records
  every requested outcome before source edits.
- The repair design places dry-run branching in the installed SDLC module, not in a
  module-specific core branch or PostgreSQL path.
- The design does not promise command-file transactionality.

## Planned commit

`B0026-C1: Record SDLC add command-file dry-run defect and repair design`

## Initial evidence

- The worktree was clean at intake and B0026 was the next unused bugfix number.
- Direct pre-repair execution of the installed command with duplicate input and
  `dryRun: true` made two persistence calls and returned `ALREADY_EXISTS` on the second.
- Existing generic `add` and SDLC snapshot/Git command tests establish the repository
  convention of returning a non-persisted preview before a mutating service call.