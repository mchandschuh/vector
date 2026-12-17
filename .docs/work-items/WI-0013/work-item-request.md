---
title: "[intake V07] Suggest links for review, and enrich a stored document after a field gap"
priority: medium
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M2. Design v3 §3 "Linking"; roadmap item V07.

## Observed need

References in a document are not always exact IDs, and a document may be stored before a field it needs exists.

## Required behavior

- Resolve exact IDs first, then candidates of the declared endpoint type. Enforce direction, cardinality, namespace and relationship policy. Similarity alone never creates a fact.
- Uncertain links become a candidate or a question. Show how many were accepted and how many reviewed.
- When a missing field becomes available, enrich the existing output. Do not create a second one.
- Tests delete an endpoint and change a cardinality between proposal and apply, reject unauthorized links, and keep the original output through enrichment.

Depends on: V05.

## Scope limits

No new relationship types and no cross-namespace links.
