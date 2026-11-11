# Local PostgreSQL Development Database

Vector requires PostgreSQL with both **pgvector** (`vector`) and **Apache AGE**
(`age`). The checked-in Compose configuration builds PostgreSQL 17 with Apache AGE
1.6.0 and pgvector 0.8.2 for the host architecture, binds it only to localhost, and
persists its data in the named `vector-postgres-data` Docker volume.

## First-time setup and software upgrades

```bash
cd /home/michael/src/personal/vector
cp .env.example .env
# Edit .env and replace VDB_POSTGRES_PASSWORD.
docker compose up --build --wait
```

The first initialization creates both `vdb` and `vdb_test`, owned by the configured
`vdb` role, and enables `vector` and `age` in each database. Docker init hooks run
only when the named volume is empty; they are intentionally idempotent for a fresh
cluster but do not repair manually removed extensions in an existing volume.

Export the application connection settings in the shell running Vector:

```bash
set -a
. /home/michael/src/personal/vector/.env
set +a
export VDB_DB_HOST=localhost
export VDB_DB_PORT="$VDB_POSTGRES_PORT"
export VDB_DB_NAME="$VDB_POSTGRES_DATABASE"
export VDB_DB_USER="$VDB_POSTGRES_USER"
export VDB_DB_PASSWORD="$VDB_POSTGRES_PASSWORD"
export VDB_DB_SSL=false
```

Migrations are an offline DevOps operation. Before a first initialization or any
software version upgrade that changes the migration inventory, stop Vector
application and worker processes, run the migration command once, then run the
post-migration bootstrap command. Normal Vector commands never apply migrations.

```bash
npx tsx /home/michael/src/personal/vector/src/cli/main.ts storage migrate --json
npx tsx /home/michael/src/personal/vector/src/cli/main.ts init --json
npx tsx /home/michael/src/personal/vector/src/cli/main.ts doctor --assert-healthy --json
```

`storage migrate --reset` is destructive and drops/recreates application tables
before applying migrations. Use it only while the application is offline and the
configured database is intentionally being discarded. `init` does not migrate or
reset storage; it installs/upgrades core schemas and protected definitions after a
successful migration.

Prepare the dedicated aggregate-audit database explicitly after its first migration or
after a migration-inventory change. This is the only test-preparation command that
mutates the test database; it runs `storage migrate`, then `init`, then a read-only
`doctor --assert-healthy` check. It never makes normal CLI startup run migrations.

```bash
cd /home/michael/src/personal/vector
set -a
. /home/michael/src/personal/vector/.env
set +a
npm run prepare:test-db
```

`npm run test:all` runs a non-mutating preflight against `VDB_TEST_DATABASE` before
starting any audit. If the database lacks the post-migration `default` namespace, it
fails fast and reports `npm run prepare:test-db`; it does not silently migrate or
initialize a database during an audit.

Use the same dedicated test database for PostgreSQL integration tests:

```bash
set -a
. /home/michael/src/personal/vector/.env
set +a
VDB_DB_HOST=localhost VDB_DB_PORT="$VDB_POSTGRES_PORT" VDB_DB_NAME="$VDB_TEST_DATABASE" \
  VDB_DB_USER="$VDB_POSTGRES_USER" VDB_DB_PASSWORD="$VDB_POSTGRES_PASSWORD" VDB_DB_SSL=false \
  npx vitest run tests/integration/relationshipDefinition.integration.test.ts
```

## Verify server prerequisites

```bash
docker compose exec postgres psql -U "$VDB_POSTGRES_USER" -d vdb -c "SELECT version();"
docker compose exec postgres psql -U "$VDB_POSTGRES_USER" -d vdb -c "SELECT extname, extversion FROM pg_extension WHERE extname IN ('age', 'vector') ORDER BY extname;"
docker compose exec postgres psql -U "$VDB_POSTGRES_USER" -d vdb_test -c "SELECT extname, extversion FROM pg_extension WHERE extname IN ('age', 'vector') ORDER BY extname;"
```

## Lifecycle

```bash
docker compose stop                 # stop while retaining data
docker compose up -d                # restart
docker compose logs -f postgres     # inspect startup
docker compose down                 # remove the container, retain named data volume
```

To deliberately destroy all local Vector database data, run
`docker compose down --volumes`; this is destructive. Do not use
`vector storage migrate --reset` unless the current configured database is
intentionally being discarded.