# B0024-01 — Record and design the category-level facade contract

## Objective

Create the durable bugfix and current-task evidence contract before runtime changes.
Classify the problem as a generic agent API documentation/failure contract defect with
P9-76 as an integration consumer.

## Required work

1. Record the root cause, scope, non-goals, dependencies, and SOLID boundaries.
2. Define evidence tiers for descriptor, manifest, facade, controller, and live-owner
   requirements.
3. Map numbered commits to exact files and validation commands.
4. Review that P9-80 remains outside the change boundary.

## Acceptance criteria

- B0024 has a canonical status header and linked numbered steps.
- `.docs/current-task/{todo,notes,review}.md` records every requested outcome before
  runtime edits.
- The architecture separates trusted descriptor metadata, manifest projection, facade
  help/failure formatting, Cline execution, and terminal attempt state.

## Planned commit

`B0024-C1 — Record agent facade documentation and failure contract`

## Evidence

- B0024-C1 committed as `eb65ebb`.
- Intake dossier and architecture review were created before runtime edits.
