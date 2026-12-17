---
title: "[intake V04] Hand linked documents to downstream work exactly once, and own the M1 acceptance test"
priority: high
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M1, its last item. Design v3 §3 "Linking and the downstream boundary", §11.1 "Fence the commit", §11.3, §11.4; roadmap item V04.

## Observed need

A work definition that reacts to a new record can see it before its links exist. A worker that lost its lease must not be able to write its result.

## Required behavior

- Consumers that need the complete graph are triggered by the linked intake item and resolve the exact output versions. Raw record events for intake outputs are held back until then, unless a definition declares that it is safe early.
- Discovered targets, or the reason for skipping them, are committed together with the cursor. Work beyond the fan-out limit is stored before the cursor moves.
- A definition installed after the documents were linked can still find them.
- The transaction that writes an effect checks lease, claim token, activation generation and target version. A worker whose lease expired between validation and commit writes nothing, and exactly one successor effect is accepted.
- Build the shared acceptance fixture of design §11.3, step 1, with a synthetic service report, a disposable PostgreSQL database, a real server and a worker, without provider credentials. It proves the four points of "First acceptance scenario" in the roadmap, including killing the worker and repeating the command.
- Start the shared benchmark: raw serial and contended results with the manifest of design §11.4.

Depends on: V03.

## Scope limits

The follow-up is a harmless marker. No worker-count sweep.
