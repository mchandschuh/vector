---
title: "[intake V12] BUG: changing a work definition or its module version stops discovery"
priority: high
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M4; can start at once. Design v3 §6 "Repair existing upgrade defects first"; roadmap item V12. Replaces the draft `work-definition-upgrade-continues` by `claude-main-session`.

## Observed need

That draft reports a reproduction on 2026-12-16 at `0316ae1` against PostgreSQL with the real `AgentWorkReadinessCycle`: a definition was active at 1.0.0, its module was installed at 1.0.1 and two records changed. Every later cycle reported `failedDefinitions: 1` and processed nothing. `processCycle` throws `AGENT_WORK_ACTIVE_DEFINITION_IDENTITY_MISMATCH` and its `catch` drops the reason. Nothing in `src/` calls `disable`. After disabling the old activation directly, the new one started at the current journal head, so the two changes were never processed.

## Required behavior

- Repeat the reproduction on current `master`.
- When a module's installed version changes, its definitions continue under a new activation from the old one's committed position, in the installation transaction. No journal change is skipped or repeated.
- An old activation can no longer move the new position. Keep a history of superseded activations.
- Definitions that were paused, disabled or failed stay so. The cycle no longer reactivates a disabled one by itself; a command does.
- Unclaimed work is evaluated again under the new version, including targets behind the position.
- Status names each failed definition, its error code and its lag.
- Tests move the position during a switch and account for every change before, during and after it.

Depends on: nothing open.

## Scope limits

No replacement of code in a running process. Leased work that outlives an upgrade is V22; until then an upgrade waits for it (V14).
