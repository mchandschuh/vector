---
title: "[intake V05] Route untyped documents by rules, and hold or ask when they do not fit"
priority: medium
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M2. Design v3 §3 and §4 "Route the need"; roadmap item V05.

## Observed need

After M1 the caller must name the type. Documents without one need routing, and those that fit nothing must wait visibly instead of failing or being stored wrongly.

## Required behavior

- Normalize input, match it by declared rules, open a versioned question when the match is ambiguous, and open or join a vocabulary gap when nothing fits.
- A gap is unique per scope, owner and normalized requirement. It records the missing capability, example tests, the affected items and the failed stage.
- Rejected and malformed input stays visible with its reason.
- Waiting holds no lease. An answer returns the item to the stage that stopped; a stale answer has no effect.
- Tests race two equivalent gaps, a late answer and a catalog change: one open membership per requirement, no lease on a wait and exactly one valid transition. A restart and an answer finish an item without resubmission.

Depends on: V04.

## Scope limits

Vector's questions stay independent of sdlc's question inbox. No model (V06) and no request filing (V16).
