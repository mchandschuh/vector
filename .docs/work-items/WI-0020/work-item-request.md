---
title: "[intake V14] Upgrade a module in the running server, with private confirmation and automatic rollback"
priority: medium
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M4. Design v3 §6 "Commit, confirm, publish"; roadmap item V14.

## Observed need

Upgrading a module needs a restart today. The owner wants it done live, with every attempt recorded, postponed when work does not finish within 30 seconds, and rolled back automatically when confirmation fails (decisions of 2026-12-17).

## Required behavior

- `vector module upgrade --release <id>` records the attempt before anything else happens, returns its ID, and runs one upgrade at a time.
- Phases: prepare, drain, commit, private confirmation, open. One transaction covers every affected namespace: definitions, installation records, definition handover (V12), journal changes and the attempt itself.
- Requests are admitted only after confirmation. Until then nothing of the candidate is visible outside and it causes no external effect.
- Confirmation writes an example of every type and relationship of the module through the real write path and rolls it back.
- A failed confirmation restores the earlier state as its own linked attempt while admission stays closed. A failed first installation restores absence. If restoration cannot be proven, the scope stays closed and reports it.
- Postpone while an affected lease is active. Refuse releases with migration steps until V23.
- Tests stop the coordinator, or lose the commit response, in every phase: exactly one serving generation remains, matching every namespace. The process ID does not change in a live upgrade or rollback.

Depends on: V10, V11, V12, V13.

## Scope limits

One server per database. No hot upgrade of Vector's core and no forced end of running work.
