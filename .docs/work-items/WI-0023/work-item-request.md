---
title: "[intake V17] Follow a gap through review, release and upgrade to the finished document"
priority: medium
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M5, its last item. Design v3 §5 and §11.3; roadmap item V17.

## Observed need

The whole loop has to be shown to work with real parts: document, gap, request, reviewed change, sdlc release, live upgrade, finished document.

## Required behavior

- Connect releases to the gaps they answer. Show work that is complete but not released, and releases that are not installed.
- Own the shared acceptance run across repositories, with a real bound disposable repository and an installed sdlc. Two documents share one gap; filing loses its response; a first release fails confirmation and is rolled back; a corrected higher release wakes both; nobody submits again.
- Keep one correlated record of the run that can be replayed. Simulated parts are labeled; a simulated release does not count.

Depends on: V15, V16 and, in sdlc, S03, S04 and the installed subset of S07.

## Scope limits

No unattended dispatcher and no automatic promotion (V19, V20).
