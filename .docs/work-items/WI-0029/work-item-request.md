---
title: "[intake V23] Migrate existing records with ordered, resumable code steps"
priority: low
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M8. Design v3 §8; roadmap item V23.

## Observed need

The owner wants a module to declare which records need updating and a function that updates them, applied in order, built once and not again. Today an approved compatibility plan lets records through that do not fit the new schema, and nothing repairs them; `moduleInstallation.ts` leaves that to "a future migration executor".

## Required behavior

- A module supplies a structured selection, the reads it needs, a pure function and a check of the result. Vector applies the result as a typed plan: update, create, link, unlink or retire. Modules get no database access.
- Steps run in a stored order. A released step never changes; its checksum covers all its code. Corrections are new steps.
- A ledger per namespace and step is committed together with each change, so an interruption neither loses nor repeats one.
- Writes name every version they were computed from. A conflict is computed again and never overwrites an edit.
- Small batches that slow down or pause when normal work suffers. A dry run writes nothing and reports counts, samples, failures and cost.
- A step is complete only when old writers are stopped, a new scan finds nothing and the check passes. Removing a form is refused until every namespace is proven ready. An old import is converted or quarantined.
- Extend the existing mutation executor for the missing operations inside one caller-owned transaction.
- Tests race a batch, an edit, a late old writer and a removal: no lost edit, no step applied twice, no early removal. One namespace starts three releases behind.

Depends on: V14, D03.

## Scope limits

No model or human steps (V24). Core storage migrations do not change.
