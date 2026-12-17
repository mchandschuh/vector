---
title: "[intake V08] Register module repositories and detect their tagged releases"
priority: medium
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M3; can start at once. Design v3 §5 "Detect releases"; roadmap item V08.

## Observed need

Vector does not know which repositories hold its modules, which releases they have, or why one is not usable. A tag can be added after the branch tip was already seen; the review reproduced this with disposable repositories.

## Required behavior

- Register a source with repository identity, primary branch, module, baseline, allowed namespaces and trust. Registration grants no right to run or install anything.
- On demand, scan annotated `X.Y.Z` tags and report release status separately from work-item status.
- Detect a late tag although the branch did not move. Quarantine a moved or replaced tag, also when it points to the same commit. Reject lightweight tags, tags off the primary branch and broken release chains, each with its reason.
- Compare committed ref snapshots in a pure function. Identical input gives one decision and no second release record. Report the age of the last scan.

Depends on: nothing open for repositories on `master` or `main`. Custom branch names need S01 (sdlc).

## Scope limits

Read-only. No schedule (V09), installation or remote access.
