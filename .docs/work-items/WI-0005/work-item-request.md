---
title: "[intake D02] Provide a blank, versioned template for module repositories"
priority: low
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Needed by V18. Design v3 §4; roadmap item D02, placed in Vector unless the owner prefers a repository of its own.

## Observed need

New module repositories need a known, tested starting point.

## Required behavior

- A template with package version, module entry point, catalog, guidelines, gates, schema tests, the D01 release check and `acceptance: "on"`.
- Build it twice in independent locations: different repository identities, the same content, and no copied binding, requests, history or personal data.
- Show a first vocabulary change passing through sdlc in a repository made from it.
- Proposed first versions: baseline 1.0.0, first addition 1.1.0.

Depends on: D01, S01 (sdlc). Related in sdlc: WI-0244.

## Scope limits

No real domain, and no remote repository.
