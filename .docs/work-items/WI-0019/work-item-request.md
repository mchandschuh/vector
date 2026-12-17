---
title: "[intake V13] Make everything built from modules replaceable as one generation"
priority: medium
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M4. Design v3 §6 "Prepare"; roadmap item V13.

## Observed need

The server builds its module registry, commands, resolvers and providers once and keeps direct references. Durable operations, worker calls and the readiness cycle run outside the command queue, so nothing can currently guarantee that work sees only one version.

## Required behavior

- One generation holds everything built from modules. The database pool, listeners, server ownership and health stay outside it.
- Every entrance takes a generation when work starts and releases it when work ends: CLI requests, command files, durable operations, claims, worker results, readiness cycles and jobs.
- Admission can be closed and opened. While closed, running work finishes, health answers, and new work waits within a limit or gets an explicit retryable answer.
- With a busy worker and a durable operation, force the drain limit on every entrance. The old generation keeps serving and no handle leaks.
- Measure drain time, waiting depth, refusals, pause and memory kept.

Depends on: V01.

## Scope limits

No upgrade yet, and no other change in behavior.
