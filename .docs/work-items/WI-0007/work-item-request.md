---
title: "[intake V01] Run a deterministic work definition through the real queue, with a tested lock order"
priority: high
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M1. Design v3 §11.1; roadmap item V01.

## Observed need

Work definitions must have model and prompt components, so a simple deterministic follow-up cannot run through the queue. The roadmap review also found, by reading the code and not by reproducing it, that claiming takes a queue row before the target's advisory lock, while reconciliation takes that advisory lock and can then delete the same row. Two connections could wait for each other.

## Required behavior

- Admit the smallest deterministic core invocation, without a model or prompt, and run a harmless domain follow-up through the actual queue and a worker.
- Targets do not depend on a repository. Each failing definition reports its own error code.
- Extract the claim decision as a pure function with its own tests.
- Against PostgreSQL, force claim, reconciliation and lease expiry to overlap with a barrier on independent connections, then reverse the order. First establish whether the suspected deadlock occurs, and record the result either way. If it does, give all these paths one documented lock order.
- Required: no lock cycle, no duplicate live claim, no skipped valid entry behind a blocked one.
- Record queue wait and lock wait samples. The regressions of WI-0002 keep passing.

Depends on: nothing open.

## Scope limits

No intake stages, no new queue or scheduler, no throughput target.
