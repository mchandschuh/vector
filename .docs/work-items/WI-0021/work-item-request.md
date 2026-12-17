---
title: "[intake V15] Resume held documents when a confirmed upgrade covers their gap"
priority: medium
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M4, its last item. Design v3 §6 "Resume without another submission"; roadmap item V15.

## Observed need

Documents wait for vocabulary. After it arrives they must continue without being submitted again, and only those it really covers.

## Required behavior

- Confirmation stores a local signal in each affected namespace, in the same transaction. A completed migration does so too.
- A gap closes only after its own acceptance examples pass against the installed module. A matching work-item reference is supporting evidence, not proof.
- Held items resume in bounded pages at the stage that stopped. A reconciliation scan finds covered gaps whose signal was lost, and items that arrived meanwhile.
- The same miss against the same version does not loop; a second one asks a person.
- Extend the V04 fixture with two namespaces, a failed confirmation and a lost signal. Nothing resumes on failure. The next good release resumes only covered items, and the result equals that of a clean run.

Depends on: V05, V09, V14.

## Scope limits

No request filing (V16).
