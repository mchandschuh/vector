# B0052-02 — Package and exercise the containerized Vector runtime

## Objective

Package Node, the compiled Vector runtime, and the checked-in module tree in a
dedicated Compose `vector` service connected to the separate PostgreSQL service.

## Implementation

- `docker/vector/Dockerfile` builds from `node:24-bookworm-slim`, installs the locked
  dependency tree, compiles TypeScript, prunes development dependencies, and runs the
  HTTP server as the non-root `node` user.
- `compose.yaml` retains PostgreSQL as a separate service and adds `vector` with:
  - Compose-network PostgreSQL connection at `postgres:5432`;
  - local-only host publication at `127.0.0.1:${VDB_HTTP_PORT:-10001}`;
  - health dependency on PostgreSQL;
  - explicit trusted module roots and required integrity;
  - configurable read-only module mount at
    `/data/personal/janus/vector/checkout/modules`.
- `.dockerignore` keeps documentation, tests, local dependencies, build output, logs,
  and credentials out of the image build context.
- `docs/development-vector-http.md` documents startup, HTTP requests, trust/runtime
  behavior, and the Janus-compatible module path.

## Required evidence

- Rendered Compose configuration shows separate PostgreSQL and Vector services,
  `postgres:5432`, local-only HTTP publication, and the trusted module mount.
- Compose Vector image build passes.
- Fresh local Compose startup reaches healthy PostgreSQL and Vector services.
- `/healthz` returns `200` with the loaded command count.
- `/v1/command-file` executes non-mutating `command list` and `command module list`.
- Invalid command-file input returns `400` without invoking the runtime.
- Container identity/image digest is recorded in the current-task dossier.

## Limitations

- The smoke used the repository's own Vector PostgreSQL volume and credentials, not
  Janus's durable `/data/personal/janus/postgres/data` volume.
- The smoke proved core command discovery and HTTP transport. It did not install or
  reload a persisted SDLC module in the container.
- Janus integration remains a follow-on consumer task; this step made no Janus changes.

## Planned commit

`B0052-C3: Package the Vector HTTP runtime container`