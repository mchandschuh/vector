---
title: "[intake V27] Turn one document into several linked records"
priority: low
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Optional increment A2. Design v3 §3; roadmap item V27.

## Observed need

One document can describe several things. M1 allows one primary output.

## Required behavior

- A manifest names each output by a stable role and says which are required. Each role has exactly one output.
- The document counts as linked only when all required roles are linked. A failed role is repaired alone, without a second copy of the others.
- More outputs than one discovery step allows continue in bounded pages, with limited memory.
- Tests exceed that limit, interrupt two pages and replay one role, while unrelated work continues.

Depends on: V04.

## Scope limits

No new way to classify (V06).
