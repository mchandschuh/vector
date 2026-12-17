---
title: "[intake V09] Observe module repositories on a schedule"
priority: medium
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M3. Design v3 §5 "Detect releases" and §9; roadmap item V09.

## Observed need

A release must be found even when every notification is lost.

## Required behavior

- Durable scheduled host definitions on the existing queue, with capability and authority checks, random delay, and catch-up after a restart.
- Observation runs with a read-only identity and its own capacity limit, so it cannot starve other work.
- Scans of one source do not overlap. 100 repeated wake-ups lead to one release decision, while another source still makes progress.
- With notifications disabled, a new tag is found once. Measure the time from tag to detection and the cost of a scan.

Depends on: V01, V08.

## Scope limits

No second scheduler or daemon. No installation.
