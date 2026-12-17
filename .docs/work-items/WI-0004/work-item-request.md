---
title: "[intake D01] Add a test module and a standalone check of module releases"
priority: medium
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Needed by V10; can start at once. Design v3 §5 "Produce an immutable release"; roadmap item D01, placed in Vector because the roadmap names no repository and Vector defines the module format.

## Observed need

A module release must say what changed, why, for which work item, and what happens to existing data. Modules have no such record today. They also state their version in `index.mjs`, `package.json` and `module-catalog.json`, which can disagree.

## Required behavior

- Define the versioned format of `changes/<work-item>.json` as in design §5, with a schema.
- A check that runs without a Vector server compares two versions of a module and refuses: undeclared or missing changes, an edited released change or step, steps without a clear order, and a version raised too little for its changes.
- `package.json` is the one source of the version; the others are derived from it or checked against it.
- A small synthetic test module, in test assets, covers a valid addition, an undeclared change, an edited step and an incompatible removal, and serves M1 as its pilot domain.
- The command can be named as a release check in sdlc (S03, S06).
- A change to executable code is always reported, because it needs its own approval.

Depends on: nothing open.

## Scope limits

Existing modules are not converted here. No production vocabulary in Vector's core.
