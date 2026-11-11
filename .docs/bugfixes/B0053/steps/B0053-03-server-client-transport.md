# B0053-03 — Add the server/client transport contract

## Objective

Provide a typed local transport that clients can use to communicate with the already-running
server without creating a second Vector runtime.

## Design

- Use an explicit `VECTOR_SERVER_ENDPOINT` discovery contract.
- Preserve the existing command/service façades rather than duplicating domain logic in HTTP.
- Add correlation and idempotency fields where asynchronous submission requires them.
- Keep local-only exposure and bounded request/error handling.

## Implement

- Add client transport and server API adapters.
- Reuse existing command-file semantics for bounded commands.
- Add operation/status and worker protocol seams only where their later steps require them.

## Test

- Contract tests for success, unavailable endpoint, malformed input, and sanitized errors.
- Verify the client does not construct a direct database runtime in normal mode.

## Review

- Security-review the local endpoint and request identity boundary.
- Confirm the RPC layer delegates to existing services.

## Commit

`B0053-C05: Add the Vector server client transport contract`