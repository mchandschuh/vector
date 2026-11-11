# B0052 — Provide a containerized Vector command-file HTTP runtime
## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Provide a Vector-owned long-lived Node runtime container with a local-only HTTP
endpoint that accepts the existing command-file JSON contract and executes it through
the existing trusted command-file runner. Janus will consume this endpoint instead of
launching ad hoc host-side Node processes or a short-lived generic Node container for
normal Vector operations.

## Observed gap

The current Vector deployment exposes PostgreSQL through Compose but has no
Vector-owned application container or HTTP execution boundary. Direct CLI probes from a
runtime checkout are not an authoritative container execution path, and a PostgreSQL
container cannot execute the Vector Node CLI. The existing command-file runner already
defines the required JSON document shape and sequential semantics, but it only accepts
filesystem paths through the CLI.

## Scope

- Add an in-memory command-file execution seam that preserves the existing schema,
  normalization, sequential order, stop-on-error, runtime-context, and result behavior.
- Add a local HTTP server with:
  - `GET /healthz` for process liveness;
  - `POST /v1/command-file` for one command-file document or sequential command-file
    array;
  - bounded JSON request size;
  - structured Vector error responses;
  - serialized command-file execution against one loaded runtime;
  - graceful runtime/server shutdown.
- Add a Node-containing Vector runtime image and a Compose `vector` service connected to
  the existing PostgreSQL service.
- Keep the HTTP listener localhost-only at the host boundary by default.
- Add focused HTTP, command-file, startup, typecheck, lint, build, and container
  validation evidence.

## Explicit non-goals

- No arbitrary shell, executable path, Docker, or process execution endpoint.
- No new Vector command schema; the endpoint reuses the existing command-file document
  contract.
- No new PostgreSQL schema or migration.
- No automatic database reset, destructive volume operation, module installation, or
  graph mutation as part of server startup.
- No Janus repository changes in B0052; Janus integration will consume the Vector HTTP
  contract after this runtime is proven.
- No claim that a live Janus database/module configuration is compatible until the
  container-backed endpoint is exercised against that runtime.

## Ordered steps

1. **B0052-01 — Define the HTTP command-file contract and runtime boundary.** Add the
   bugfix/task dossier, in-memory runner seam, HTTP server, validation, errors, and
   focused tests.
2. **B0052-02 — Package the Vector runtime container.** Add the Node image, Compose
   service, environment/port documentation, and container-backed smoke validation.
3. **B0052-03 — Close evidence and publish Janus integration contract.** Record exact
   passing evidence, limitations, image/runtime identity, and the follow-on Janus
   adoption boundary.

## Current status

The B0052-C1 design boundary, B0052-C2 HTTP implementation, and B0052-C3 container
packaging are committed. B0052-C4 records the final evidence and follow-on Janus
consumer boundary. Existing B0051 work was committed before this bugfix began as
`26cf9a568aca8f3069a8e650884dbdae15acfc26`.

## Planned commits

| Commit | Purpose | Main artifacts | Required evidence | Status |
| --- | --- | --- | --- | --- |
| B0052-C1 | Record the bounded runtime/API design and evidence contract. | B0052 README/step; current-task dossier | documentation review; scoped diff; `git diff --check` | proven (`2123d740`) |
| B0052-C2 | Add the in-memory command-file seam, HTTP server, tests, and server entrypoint. | `src/core/cli/commandFileRunner.ts`; `src/server/**`; tests | focused Vitest (16 tests); typecheck; lint; build; diff check | proven (`7d860c62`) |
| B0052-C3 | Add the Node runtime image and Compose vector service. | `docker/vector/Dockerfile`; `compose.yaml`; `.env.example`; runtime docs | Compose config; image build; container health/HTTP smoke | proven (`9cede7a7`) |
| B0052-C4 | Record final evidence and follow-on Janus boundary. | B0052 docs; current-task dossier | final diff/status; exact evidence review | proven (closure commit) |

## Ownership and authority

- Vector source, CLI contracts, runtime startup, command registry, and command-file
  semantics remain authoritative in this repository.
- PostgreSQL remains a separate Compose service and persistence authority.
- The HTTP endpoint is an operator transport boundary only; it does not grant approval,
  evidence, execution, deployment, or Workflow authority beyond the submitted Vector
  command's existing behavior.
- Janus remains responsible for its own container/data paths and will not be changed by
  this bugfix.

## Final evidence and disposition

- B0052-C1: `2123d740db3ad5d78fd4633ecd85096db16c294e`.
- B0052-C2: `7d860c62ba9b446d664aaf9948c2cb740e19858e`.
- B0052-C3: `9cede7a75eb790e2b7539d123ef10cd3b166c7bf`.
- Focused runner/HTTP suite: 16 tests passed.
- Typecheck, lint, build, Compose rendering, image build, and `git diff --check` passed.
- Repository-local Compose smoke reached healthy PostgreSQL and Vector services.
- Live local HTTP smoke passed for health, command discovery, module discovery, and
  invalid-document rejection.
- Runtime image digest during smoke:
  `sha256:9d130e3d32dcdeba4e78eb21526359c2274f7d98c1c45f52a9b841ea7e10858c`.
- B0052 is complete at its stated Vector-owned runtime/API boundary. Janus durable
  database/module qualification and Janus HTTP client adoption remain a follow-on task;
  they are not silently claimed by this bugfix.