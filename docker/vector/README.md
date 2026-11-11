# Vector runtime image

The image runs the authoritative Vector server as an external-supervisor-managed process:

```sh
docker build -f docker/vector/Dockerfile -t vector-runtime:node24 .
docker run --rm -p 127.0.0.1:10001:10001 vector-runtime:node24
```

The server reads database, module, embedding, and HTTP settings from the `VDB_*` environment
variables resolved by Vector. The image does not start PostgreSQL. Compose or another supervisor
must provide that dependency and may probe `GET /healthz` for liveness and `GET /readyz` for
readiness. The default publication remains localhost-only in `compose.yaml`.

Health responses contain bounded operational facts only; credentials and provider secrets are never
included.


## Lifecycle contract

The server handles `SIGINT`/`SIGTERM` by stopping supervisors/operations, closing the HTTP listener,
releasing its PostgreSQL singleton lease, and closing runtime state. The worker handles the same
signals by stopping its attempt loop, cleaning up the active Cline session, and revoking its durable
registration generation.

`/healthz` is liveness only. `/readyz` is readiness and returns `503` while startup is incomplete or
a configured supervisor is stopping/degraded. Worker facts are reported as `external` when the
server is packaged with the independently supervised worker contract; the server does not claim to
own the worker process.

## Worker process

The independently restartable worker is a separate external-supervisor process. It uses only the
HTTP worker protocol and never connects directly to PostgreSQL:

```sh
docker run --rm \
  -e VECTOR_SERVER_ENDPOINT=http://host.docker.internal:10001 \
  -e VECTOR_AGENT_PROFILE_ID=operator.profile \
  -e VECTOR_AGENT_PROFILE_VERSION=1 \
  -e VECTOR_AGENT_CAPABILITIES=agent.read \
  vector-runtime:node24 node bin/vector-agent-worker.js
```

Required worker settings are `VECTOR_SERVER_ENDPOINT`, `VECTOR_AGENT_PROFILE_ID`, and
`VECTOR_AGENT_CAPABILITIES`; `VECTOR_AGENT_API_KEY` is optional and remains worker-local. The
worker registers/renews/revokes its generation, polls bounded claims, and exits non-zero when the
runtime configuration or compiled worker build is absent. An external supervisor should restart it
after an unexpected exit and should send `SIGTERM` for bounded cleanup.

The image intentionally does not add a second PostgreSQL service or a worker service to the
repository's Compose file; Janus or another operator owns that deployment topology.