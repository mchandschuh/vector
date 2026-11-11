---
status: planned
---

# B0058-04 — Verify SDLC compatibility and close the common-policy gate

## Objective

Migrate or adapt representative SDLC AgentWork definitions to the common trigger/structural
policy path and complete the B0058 regression/evidence gate.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/.cline-iterate/prompt.md`
- All preceding B0058 steps and their completion records.
- Representative SDLC target/readiness providers and tests.
- Current B0056 prerequisite status and any accepted generic-contract replacement.

## Design

Use the smallest compatibility migration that proves common core mechanics do not alter SDLC
semantic decisions. Preserve provider-owned reason codes, dependency invalidation, readiness
outcomes, execution requirements, and scheduling order.

## Implement

- Update representative SDLC definitions/configuration only as required by the proven common
  policy contracts.
- Repair regressions discovered by the gate; do not add habits behavior or namespace execution.
- Update documentation/provenance for migrated definitions.

## Testing

### Bespoke PostgreSQL container process

Unit and static checks do not need PostgreSQL. Every PostgreSQL-backed test or audit for this
step must use a newly started disposable repository fixture; never reuse the shared
`vector-postgres` container, a named volume, or an unknown database. Use the repository image
`vector-postgres:pg17-age-1.6.0-pgvector-0.8.2` (built from
`/home/michael/src/personal/vector/docker/postgres/Dockerfile`) and follow this process:

```bash
set -euo pipefail
set -a; . ./.env; set +a # container startup only; never print the sourced values
IMAGE=vector-postgres:pg17-age-1.6.0-pgvector-0.8.2
CONTAINER="vector-pg-b0058-04-$$"
PORT=55438 # choose a unique unused host port for this run
DATA_DIR="/tmp/${CONTAINER}-data"

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  rm -rf -- "$DATA_DIR"
}
trap cleanup EXIT INT TERM

mkdir -p "$DATA_DIR"
docker run --detach --rm --name "$CONTAINER" \
  --publish "127.0.0.1:${PORT}:5432" \
  --volume "$DATA_DIR:/var/lib/postgresql/data" \
  --volume "$PWD/docker/postgres/initdb:/docker-entrypoint-initdb.d:ro" \
  --env POSTGRES_USER="$VDB_POSTGRES_USER" \
  --env POSTGRES_PASSWORD="$VDB_POSTGRES_PASSWORD" \
  --env POSTGRES_DB="$VDB_POSTGRES_DATABASE" \
  --env VDB_TEST_DATABASE="$VDB_TEST_DATABASE" \
  "$IMAGE"
until docker exec "$CONTAINER" pg_isready -U "$VDB_POSTGRES_USER" -d "$VDB_POSTGRES_DATABASE" >/dev/null 2>&1; do
  sleep 1
done

DB_ARGS=(
  --db-host 127.0.0.1
  --db-port "$PORT"
  --db-name "$VDB_TEST_DATABASE"
  --db-user "$VDB_POSTGRES_USER"
  --db-password "$VDB_POSTGRES_PASSWORD"
  --no-db-ssl
)
npm run prepare:test-db -- "${DB_ARGS[@]}"
run_status=0
node scripts/test/<step-specific-audit>_test.js --strict "${DB_ARGS[@]}" || run_status=$?
# Or, when this step uses the canonical aggregate:
# npm run audit:log-all --strict

cleanup
trap - EXIT INT TERM
test ! -e "$DATA_DIR"
if docker ps --format '{{.Names}}' | grep -qxF "$CONTAINER"; then
  echo "dedicated PostgreSQL container still exists" >&2
  exit 1
fi
exit "$run_status"
```

Pass the same explicit `DB_ARGS` to every host-side database-backed command that accepts them.
Do not use `VDB_DB_*`, `VDB_POSTGRES_*`, `.vdbrc`, or `.vdbrc.json` to select the application
connection. Record only redacted container/image/port, preparation, test, and cleanup evidence;
never record credentials, raw prompts, or raw provider output.

- Full affected SDLC/module/unit suite.
- Fresh PostgreSQL readiness/reconciliation/claim tests.
- Negative authority and no-semantic-bypass tests.
- YAML source-integrity/reload/teardown tests.
- Typecheck, lint, build, diff, and applicable strict audit suites.

## Review

- Common event/structural mechanics are proven generic.
- SDLC semantic readiness remains in `modules/sdlc`.
- B0059 can consume the namespace/bootstrap configuration without changing this gate.
- All residual failures have exact owners and next actions.

## Commit

`B0058-C05: Verify common AgentWork policy compatibility`

## Completion record

Record exact commands/results, evidence tier, residual blockers, and commit hash. Do not mark
B0058 complete if a required fresh database or source-integrity gate is unavailable.
