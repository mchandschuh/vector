---
title: "[intake V18] Create and set up a module repository for a new domain"
priority: low
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M6. Design v3 §4 "Provision under a durable operation ID"; roadmap item V18.

## Observed need

When no module owns a domain, a repository has to be created, bound to sdlc, given a baseline and registered. An interruption must not leave two repositories or overwrite something else.

## Required behavior

- After a person approves the new domain, reserve module, owner, path and template under one operation ID. Prefer extending an existing owner.
- Create it from the D02 template, bind it to a verified sdlc bundle, set up the host, create the baseline release and register the source.
- Interrupt after each step: recovery finishes the same repository, with one identity and no unrelated writes. A directory that does not belong to the operation is never touched.
- Copy no identity, binding, history, work items or secrets from the template. Prove it with two independent locations.

Depends on: V17, D02, S03 (sdlc). Related in sdlc: WI-0244 and WI-0257 (a linked worktree is registered as a separate repository).

## Scope limits

Local repositories only. Remote creation needs separate authority.
