---
title: "[intake 00] Adopt the intake and hot-upgrade design v3 and its roadmap"
priority: high
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


## Observed need

The owner had the intake and hot-upgrade plans reviewed against Vector, sdlc, llm and langgraph-exec, and received a design (v3), an eight-milestone roadmap with 45 items, and a repository review. The other `[intake ...]` requests cite these documents, so they must be in the repository. They replace the drafts `hot-module-upgrade-design` and `hot-module-upgrade-design-v2`.

Source on this machine: `/home/michael/src/roadmaps/vector-intake-2026-12-17/`, extracted from an archive with SHA-256 `1afdbca4c75c1cb9267f2409ac76263b32ae10f4721f172d9f33936a59603c89`; every file matched its `SHA256SUMS`.

## Required behavior

- Commit `10-intake-and-hot-upgrade.md`, `11-intake-roadmap.md` and `12-integration-review.md` to `.docs/workflows/intake/`, and `work-items.json` beside them, unchanged except for the corrections below. Change the archive-relative links to `evidence/` so that none is broken.
- Update documents 01 to 09 and the README of that directory as "Amendments to earlier plans" in document 12 says, and state that v3 governs where they differ.
- Add a section "Changes since the review" to document 11:
  - the state of the cited work items, read again on the day of the commit; on 2026-12-17, 25 of them had already changed;
  - the owner's decision of 2026-12-17 that releases are automated, and pushed to the Git remote, by default, with configurable checks that can block them. It replaces "Human-driven initially" (S04), the order in which S09 must come before automated publication, and R1 as the only route to a remote;
  - S03, S04 and S06 as filed in sdlc carry that decision;
  - G01 also needs llm to install without sibling checkouts: llm's own `package.json` has two `file:` dependencies;
  - where D01 to D03 live, see their requests.
- Add a table from each planning key to its work item ID as they are filed.

## Scope limits

Documents only. The evidence folder is not committed; document 12 summarizes it.
