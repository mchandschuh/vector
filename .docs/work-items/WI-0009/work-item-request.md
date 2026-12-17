---
title: "[intake V03] Store a typed document with its provenance and required links in one step"
priority: high
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M1. Design v3 §3 "State transitions" and "Linking", §11.1; roadmap item V03.

## Observed need

A submitted document of a known type must become a governed record with its origin and required relationships. A failure halfway must not leave a record without them.

## Required behavior

- Use the explicit type, the current schema and exact references from the submission. A target without a registered schema is refused, never written unvalidated.
- One mutation plan commits the record, its `derivedFromIntake` provenance, the required links, the output mapping, the item's final state `linked` and the receipt. At most one output per item and output role.
- Define the provenance predicate in core before its first use.
- Determine all locks before the first write, in a fixed order, and check every version read again at commit.
- Tests inject a failure after every planned write and before the commit: all or nothing. A replay after a lost response returns the same effect.
- An unknown reference keeps the document, with a visible reason and no downstream effect. An operator can correct it and resume explicitly.

Depends on: V01, V02.

## Scope limits

No questions, rules, classification or suggested links (V05 to V07).
