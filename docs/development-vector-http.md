# Local Vector HTTP runtime

The Vector Compose stack now includes two separate services:

- `postgres`: PostgreSQL 17 with AGE and pgvector;
- `vector`: the Node-based Vector runtime and command-file HTTP endpoint.

The Vector service is built from `docker/vector/Dockerfile`, contains the compiled
runtime and the module tree staged in `build/modules`, and connects to PostgreSQL over the Compose
network. It is not executed inside the PostgreSQL container.

The service also mounts `VDB_MODULES_HOST_PATH` read-only at
`/data/personal/janus/vector/checkout/modules`. The default is `./build/modules`,
where `scripts/local-instance.mjs` stages the selected domain modules
from their `vector-module-<id>` repositories. Set this to the Janus runtime module directory when the
database contains persisted module identities with that source path; the module
integrity and trust policy still apply and no module is installed automatically.

## Start the local stack

```bash
cp .env.example .env
# Set a local development value for VDB_POSTGRES_PASSWORD.
docker compose up --build --wait
```

The endpoint is published only on the local machine:

```text
http://127.0.0.1:${VDB_HTTP_PORT:-10001}
```

For normal agent and operator CLI use, the linked `vector` executable defaults
to the same local server. No endpoint environment variable is required:

```bash
vector --json command module list
vector --json doctor --namespace default
```

Set `VECTOR_SERVER_ENDPOINT` only when intentionally targeting a different
Vector server.

## HTTP contract

`GET /healthz` is a process liveness/readiness response. It does not perform a
database mutation.

`POST /v1/command-file` accepts the same JSON command-file document used by the CLI:

```json
{
  "command": "command list",
  "args": {}
}
```

or a non-empty sequential array:

```json
[
  { "command": "command list", "args": {} },
  { "command": "command module list", "args": {} }
]
```

Use `Content-Type: application/json`. The server validates the closed command-file
shape, runs entries sequentially, stops on the first failure, and returns the existing
command-file result envelope. The request body is bounded to 1 MiB by default.

Example:

```bash
curl --fail-with-body \
  -H 'content-type: application/json' \
  --data '{"command":"command list","args":{}}' \
  http://127.0.0.1:10001/v1/command-file
```

The endpoint does not accept shell commands, executable paths, Docker arguments, or
arbitrary JavaScript. It is a transport for the existing trusted Vector command
registry and command-file runner only.

## Runtime behavior

The Vector process loads the configured core/module command registry once at startup,
then reuses that runtime for HTTP requests. Requests are serialized because they share
one runtime context. Shutdown closes the HTTP server and the owned PostgreSQL pool.

Startup does not run migrations, reset data, install modules, or mutate the graph.
Prepare the database and configure trusted module sources through the normal Vector
operator workflow before relying on persisted/module-backed commands.

The default Compose environment uses the PostgreSQL service hostname `postgres` and
container port `5432`; host-side administrative access continues to use the published
PostgreSQL port `${VDB_POSTGRES_PORT:-5432}`.