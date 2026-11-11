# B0052-03 — Close evidence and publish the Janus integration contract

## Objective

Record the final B0052 implementation/evidence boundary and identify the exact
follow-on contract Janus should consume.

## Janus integration contract

- Run the Vector-owned `vector` service, not Node inside `janus-vector-postgres`.
- Send JSON command-file documents to the local-only endpoint:
  `POST http://127.0.0.1:${VDB_HTTP_PORT:-10001}/v1/command-file`.
- Preserve the existing command-file shape and one-object/array semantics.
- Use `GET /healthz` for process readiness before sending command requests.
- Keep Janus evidence descriptors/results as the durable task-side record; HTTP output
  is runtime observation and does not itself authorize graph changes.
- Configure the Vector container's read-only module mount to the runtime module source
  path when persisted installation identities require it.

## Final evidence

The B0052-C3 container smoke must be recorded with its exact Compose/image/container
identity, endpoint requests, responses, and limitations. No Janus database or source
mutation is part of this closure.

## Completion gate

- B0052 README status agrees with the evidence tier actually achieved.
- Current-task ledger records B0052-C1 through B0052-C4 hashes and validation.
- Remaining limitation is explicitly limited to Janus integration/module-persistence
  qualification, not HTTP transport readiness.

## Closure evidence

- B0052-C1: `2123d740db3ad5d78fd4633ecd85096db16c294e`.
- B0052-C2: `7d860c62ba9b446d664aaf9948c2cb740e19858e`.
- B0052-C3: `9cede7a75eb790e2b7539d123ef10cd3b166c7bf`.
- B0052-C4 is the closure commit containing this final status transition.
- Vector HTTP transport and repository-local container readiness are proven. Janus
  consumer integration is explicitly outside this bugfix's implementation scope.

## Planned commit

`B0052-C4: Record Vector HTTP runtime evidence and Janus contract`