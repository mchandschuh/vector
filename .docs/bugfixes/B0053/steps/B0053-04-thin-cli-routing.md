# B0053-04 — Route the normal CLI through the server

## Objective

Make normal `vector` invocations thin clients while retaining an explicit local path for
maintenance and recovery commands.

## Design

- Normal record, search, module, workflow, and operator commands target the managed server.
- Server unavailability is an explicit failure, not permission to start a competing runtime.
- Storage migration and emergency recovery remain explicit local modes.

## Implement

- Route selected CLI commands through the client transport.
- Preserve output and error envelopes.
- Keep local runtime startup behind an explicit option/command boundary.

## Test

- CLI-to-server routing tests.
- Server unavailable and explicit local-mode tests.
- Caller exit while the server remains available.

## Review

- Confirm normal CLI mode does not load modules or open PostgreSQL directly.
- Confirm recovery commands are not accidentally routed through an unavailable server.

## Commit

`B0053-C06: Route normal Vector CLI operations through the server`