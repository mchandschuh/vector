---
title: "[intake V20] Install verified vocabulary additions automatically, within policy and budget"
priority: low
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M7. Design v3 §6, §9 and §11.2; roadmap item V20.

## Observed need

Routine additions should not need a person. Exceptions must still reach one.

## Required behavior

- Install automatically only releases with unchanged approved code and verified additions. Removals, changes of meaning and any change to executable code ask first.
- Allow limited automatic repository creation within configured locations, counts and cost.
- Reserve budget and authority before work starts, so concurrent work cannot exceed them. Grants expire and can be revoked. Pause per source and for everything.
- Start in report-only mode, then a named pilot, then approved sources.
- Tests race reservations, expiry, pause and revocation: no unauthorized installation, no exceeded reservation. Where enforcement is missing, automation stays off for that scope.

Depends on: V17, S06 (sdlc), and V19 for new repositories.

## Scope limits

This governs what Vector installs. Whether sdlc releases and pushes automatically is decided in S06.
