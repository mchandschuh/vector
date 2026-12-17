---
title: "[intake V19] Make sure a dispatcher serves each managed repository, and only one"
priority: low
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M6, its last item. Design v3 §4, §9 and §11.2; roadmap item V19.

## Observed need

A filed request does nothing until an sdlc dispatcher runs in that repository. Today a person starts it.

## Required behavior

- Start one authorized dispatcher per repository under a lease, through the contract of S05.
- Tell apart: no dispatcher, idle, waiting for a person, and blocked. Check that request acceptance is in force.
- Carry the first release of a new repository through V15 to the finished document.
- Crash during launch and let the lease expire: one live controller at most, no change by a stale child process, and the limits per repository and host hold.

Depends on: V18 and, in sdlc, S05 and S09.

## Scope limits

No automatic promotion (V20).
