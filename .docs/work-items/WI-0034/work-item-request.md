---
title: "[intake V28] Observe module releases from a Git remote"
priority: low
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Optional increment R1. Design v3 §5; roadmap item V28, changed as described below.

## Observed need

V08 reads local repositories. When a module is released from another machine, Vector must read the remote. The roadmap item also covered publishing; the owner decided on 2026-12-17 that sdlc publishes, so publishing is S06 and only observation remains here.

## Required behavior

- Observe a read-only mirror of a configured remote, with its own credentials kept outside the local observer.
- Verify branch and tag at the remote. A branch without its tag, a delayed tag or a refused connection stays pending and is retried within limits. Nothing is installed from a partial or untrusted state.
- A local release whose push failed shows as not yet published.
- Without a configured remote there are no remote calls.

Depends on: V08, S06 (sdlc).

## Scope limits

No pushing and no creation of remote repositories.
