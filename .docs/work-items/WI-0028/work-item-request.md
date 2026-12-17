---
title: "[intake V22] Let long-running leased work finish under its old version during an upgrade"
priority: low
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M8. Design v3 §6, last point of "Repair existing upgrade defects first"; roadmap item V22.

## Observed need

Until this is done an upgrade waits for every affected lease, so a long attempt delays it. Attempts and leases store no module version.

## Required behavior

- Each attempt stores its full generation: modules, definition, activation, target version and lease token. Renewals and results go to the generation it names.
- Results are still checked against the current data rules. Upgrades that break an old form wait.
- After a restart without the exact old version, stop the attempt, reconcile its effects and evaluate the target again. Never pass an old result to new code.
- Retire generations nothing uses, and report the memory they keep.
- Several leases through an upgrade and a restart under load: no commit across generations, and uncertain effects are visible. Plot throughput, memory and lost leases against worker count.

Depends on: V14.

## Scope limits

Node cannot unload imported modules; a planned restart may still be needed and is reported.
