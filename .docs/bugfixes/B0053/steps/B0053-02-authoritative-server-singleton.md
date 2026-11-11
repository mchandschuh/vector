# B0053-02 — Enforce the authoritative-server singleton

## Objective

Prevent two Vector server processes from acting as authoritative coordinators against the same
database, even when they bind different HTTP ports.

## Design

- Acquire a session-scoped PostgreSQL advisory lock keyed by database identity.
- Hold the lock on a dedicated connection for the complete server lifetime.
- Fail closed with a sanitized diagnostic when another server owns the lock.
- Release the lock during graceful shutdown and connection teardown.

## Implement

- Add a small server-ownership lease abstraction.
- Integrate it into server startup before registry exposure.
- Add no new module-specific branch and no migration unless implementation review proves a
  generic persisted table is required.

## Test

- Unit acquisition/release and failure mapping.
- Fresh PostgreSQL integration with two server startup attempts.
- Connection-loss and graceful-shutdown behavior.

## Review

- Confirm pooled connections cannot accidentally release the lock.
- Confirm worker registrations are not confused with server ownership.

## Commit

`B0053-C04: Enforce one authoritative Vector server per database`