# B0053-01 — Define authoritative process topology

## Objective

Make the process boundary explicit before adding asynchronous behavior: one authoritative
`vector-server`, disposable thin clients, intentionally multiple replaceable workers, and
ephemeral attempt sessions.

## Design

- Preserve the existing trusted runtime and command façades as server-owned composition.
- Keep clients from opening normal PostgreSQL pools or loading trusted modules.
- Keep worker execution non-authoritative and lease-fenced.
- Retain explicit local maintenance/recovery mode without allowing silent fallback.

## Implement

- Add the topology contract and tests/documentation at the narrowest affected boundaries.
- Do not add a scheduler, service unit, migration, or provider call in this step.

## Test

- Focused topology/contract tests.
- Documentation and cross-reference review.
- `npm run typecheck`, `npm run lint`, and `git diff --check` where source changes occur.

## Review

- Verify server, client, worker, and attempt authority are distinct.
- Verify Janus deployment remains outside Vector source scope.

## Commit

`B0053-C03: Define authoritative Vector process topology`