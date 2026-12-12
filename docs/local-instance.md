# Permanent local Vector instance

This runbook operates one long-running local Vector instance backed by the
Compose PostgreSQL named volume `vector-postgres-data`. It is intended for a
release workflow: build a new image, take the Vector server offline, apply
explicit storage migrations, install/upgrade trusted modules, and restart the
server without deleting application data.

## First initialization

From `/home/michael/src/personal/vector`:

```bash
cp .env.example .env
$EDITOR .env
# Set a unique VDB_POSTGRES_PASSWORD.
# Set VDB_EMBEDDING_API_KEY if embeddings are wanted.

npm run build
node scripts/local-instance.mjs init
```

The initializer:

1. Stages the core module and the selected modules from their
   `vector-module-<id>` repositories into the ignored `build/modules`, and
   generates ignored `.vector-instance/vdbrc.json` with the module candidates and
   their integrity hashes.
2. Builds the PostgreSQL and Vector images.
3. Starts PostgreSQL and waits for `pg_isready`.
4. Runs the explicit `storage migrate` operation.
5. Runs `vector init` for core bootstrap definitions.
6. Installs the configured modules into `VECTOR_NAMESPACE`.
7. Starts the long-running Vector server.
8. Requires both `/healthz` and `/readyz` to return HTTP 200.

No `--reset` operation is used. The named PostgreSQL volume is not removed.

## Release an upgrade

After changing Vector source, schemas, modules, or dependencies:

```bash
node scripts/local-instance.mjs release
```

The release flow stops only the Vector application, keeps PostgreSQL running,
builds a new image tag, rewrites the trusted module candidate config, runs
explicit migrations/init/module installation, then starts the replacement
server. Set a stable operator-facing tag when desired:

```bash
VECTOR_RELEASE_TAG=2026-11-10-habits-v1 node scripts/local-instance.mjs release
```

If a relationship policy has changed while governed relationships already exist,
Vector may require an explicit module compatibility plan; the release command
will fail closed rather than silently reinterpret existing edges.

Each release also saves its generated trusted-module configuration under
`.vector-instance/releases/<tag>/vdbrc.json`. To roll back to a release built on
this checkout:

```bash
node scripts/local-instance.mjs rollback 2026-11-10-habits-v1
```

Rollback expects the corresponding `vector-runtime:<tag>` image to remain
available locally. It does not run migrations or reinstall modules; it restores
the exact saved module candidate configuration for that image and restarts only
the Vector service.

## Operations

```bash
node scripts/local-instance.mjs status
node scripts/local-instance.mjs logs
node scripts/local-instance.mjs backup
node scripts/local-instance.mjs rollback <release-tag>
node scripts/local-instance.mjs stop
```

Backups are written under `.vector-instance/backups/`, which is ignored by Git.
Copy them to separate durable storage for a real recovery posture.

## Module selection

Vector installs no domain modules unless you name them. List them in
`VECTOR_MODULES`, in the environment or in `.env`:

```bash
VECTOR_MODULES=habits,personal node scripts/local-instance.mjs init
```

The core module is part of Vector (`modules/core`) and is always present; do not
list it. Each domain module is its own repository named `vector-module-<id>`,
checked out beside this repository (`../vector-module-habits`, and so on). Set
`VDB_MODULE_SOURCES_ROOT` to use another directory. The selected modules are staged
into `build/modules`, leaving out `.git` and `node_modules`.

The core module and the staged modules are copied into the release image at `/app/modules`. The
generated `/app/.vdbrc.json` candidate descriptors require integrity hashes and
are recreated for each initialization/release. Do not commit that generated
file or disable integrity checking for a permanent instance.

## Runtime topology

```text
vector-postgres-data volume
          ↑
PostgreSQL (restart: unless-stopped)
          ↑
Vector server (restart: unless-stopped, localhost:10001)
```

The CLI is a client of the running server unless `--local` is explicitly used.
The initialization/release helper uses `--local` only for offline migration,
core initialization, and module installation steps.

The server does not automatically migrate, reset storage, or install modules at
startup. This is intentional: release changes remain explicit and auditable.