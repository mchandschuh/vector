---
title: "[intake D03] Add fixtures for adding, migrating and removing a record form"
priority: low
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Needed by V23. Design v3 §8; roadmap item D03.

## Observed need

The migration executor has to be judged against expectations written before it exists.

## Required behavior

- Extend the D01 test module with releases that add a form, migrate to it, remove the old one, and correct a faulty step.
- Pin examples of the old and new forms, with a transformation that is certain and one that is not.
- Include a namespace that lags behind, an old writer that is still active, a conflicting edit and a late import of old data.
- State the expected records, links and ledger counts independently of any implementation.

Depends on: D01.

## Scope limits

Fixtures and expectations only.
