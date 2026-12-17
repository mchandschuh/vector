---
title: "[intake V10] Verify a module release and preview its effect before installing it"
priority: medium
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M3. Design v3 §5 "Produce an immutable release", §6 "Prepare", §11.2; roadmap item V10.

## Observed need

A release must be proven to contain what it declares before any of its code runs in the server. Loading two versions from one directory mixes old and new helper files (tested on Node 24.21.0, 2026-12-16), so each release also needs its own directory.

## Required behavior

- Validate the change files of a release and compare them with the real difference between the two versions. Refuse undeclared and missing changes.
- Store each release in its own write-protected directory, identified by content. Refuse links, submodules, path escapes and unsupported dependencies.
- Check the candidate in a separate restricted process: no production credentials, live database, writable trusted directory or general network access. Prove each denial from outside the application.
- Where the host cannot enforce this, allow only static inspection and say so.
- Show the affected namespaces, types and records without changing anything.

Depends on: V08, D01. Coordinate with sdlc WI-0335, which plans a trusted function worker.

## Scope limits

No installation. Fixtures only; no live import of executable code.
