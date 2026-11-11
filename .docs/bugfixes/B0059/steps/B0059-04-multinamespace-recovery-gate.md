---
status: planned
---

# B0059-04 — Prove configured/all namespace recovery and teardown

## Objective

Run the complete B0059 multi-namespace gate and repair only defects introduced by namespace
scope, activation, bootstrap, or worker-claim changes.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/.cline-iterate/prompt.md`
- All preceding B0059 step files and completion records.
- B0058 completion record if available.
- B0053 worker/recovery evidence and B0056 prerequisite status.

## Design

Use a newly started disposable PostgreSQL fixture with explicit database arguments. Create at
least two namespaces and exact records in each. Exercise configured and all modes separately,
then exercise worker claim concurrency/recovery and teardown.

## Implement

- Repair only B0059 regressions found by the gate.
- Update evidence/status records with exact run IDs, commands, and limitations.
- Do not implement habits or unrelated B0056 residual audit owners.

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
CONTAINER="vector-pg-b0059-04-$$"
PORT=55442 # choose a unique unused host port for this run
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
never record credentials, raw prompts, or generated records.

- Full affected unit/module suite.
- Fresh configured-mode discovery and claim evidence.
- Fresh all-mode discovery and claim evidence.
- Historical bootstrap from sequence zero and independent cursor replay.
- Multiple concurrent leases on different exact targets.
- Worker restart/lease expiry/scope-fencing recovery.
- Namespace creation/deletion/empty namespace behavior.
- Teardown/absence of activations, cursors, registrations, projections, queue rows, attempts,
  leases, and generated records.
- Typecheck, lint, build, diff, and applicable strict audits.

## Review

- Every scope/bootstrap criterion has evidence at the correct tier.
- No accidental global serialization or cross-namespace leakage.
- No habits runtime work is hidden in the gate.
- Residual blockers have named owners and next actions.

## Commit

`B0059-C05: Prove AgentWork namespace scope and recovery`

## Completion record

Record exact commands/results, database/image identifiers without secrets, evidence tiers,
teardown proof, residual blockers, and commit hash.
