---
title: "[intake V06] Classify documents with one structured model call, measured against labeled cases"
priority: medium
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M2. Design v3 §3 and §7; roadmap item V06.

## Observed need

Rules alone cannot route every document. A model may propose a type, but must not decide what is written.

## Required behavior

- One structured completion through the existing provider adapter proposes a type with evidence and alternatives. Vector validates the proposal against the live schema, ownership and policy before anything is written.
- It runs in shadow mode against labeled cases first. Rules stay available as the fallback.
- From one labeled corpus, report correct fits, abstentions, wrong automatic decisions, tokens, latency and observed cost. Unknown usage or cost is reported as unknown.
- A cancelled or over-budget run writes nothing.
- Tests use a scripted provider. Live evaluation is separate and needs the owner's budget.

Depends on: V05. The updated llm package additionally needs L01 (llm repository): Vector pins llm at `15f0aad` with response v1, while llm now exports response v2, and the adapter accepts only a closed shape.

## Scope limits

No graph (V25). No tuning of automatic thresholds without labeled evidence.
