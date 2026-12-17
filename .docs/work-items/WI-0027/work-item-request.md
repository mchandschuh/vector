---
title: "[intake V21] Detect stalled intake and upgrade work, then repair it within limits"
priority: low
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M7. Design v3 §9 and §11.6; roadmap item V21.

## Observed need

Unattended work fails silently when a queue stalls, a signal is lost or a worker is missing.

## Required behavior

- A read-only health check, independent of the queue it watches, shows for each stalled item the cause, age, last progress, owner, attempts and the one action that would move it. A synthetic document exposes a dead queue.
- Ship reporting first. Then enable the repairs of the table in design §9, each audited, with a retry limit and a stop condition.
- Never relax trust, approve loss of meaning, change a tag or move a position to the current head.
- Inject a duplicate signal, a poisoned item, a stalled queue and a missing worker. Measure detection time, recovery time, attempts and human actions. A healthy control item still finishes.

Depends on: V15, V16, and V19 for dispatcher repair.

## Scope limits

No second metrics store or scheduler.
