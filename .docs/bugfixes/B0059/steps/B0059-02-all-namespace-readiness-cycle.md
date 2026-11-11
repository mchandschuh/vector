---
status: planned
---

# B0059-02 — Process AgentWork readiness across configured or all namespaces

## Objective

Make the server-owned AgentWork readiness cycle enumerate and process either one configured
namespace or all current namespaces with independent activation/cursor state.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/steps/B0059-01-namespace-scope-and-bootstrap-contract.md`
- `/home/michael/src/personal/vector/src/server/agentWorkReadinessCycle.ts`
- `/home/michael/src/personal/vector/src/server/agentWorkReadinessSupervisor.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/activation.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/batchCoordinator.ts`
- `/home/michael/src/personal/vector/src/core/namespaces/NamespaceService.ts`
- `/home/michael/src/personal/vector/src/core/journal/GraphChangeJournal.ts`

## Design

- Enumerate namespaces deterministically for all mode.
- For each namespace, activate the exact definition/module release and process its own cursor
  and contiguous journal interval.
- Isolate one namespace/definition failure so other namespaces continue, while returning
  bounded aggregate status and preserving the failed scope for retry.
- Use explicit bootstrap mode per namespace; never use an unaligned scan-current shortcut.
- Keep the supervisor lifecycle single-cycle for cursor safety, while allowing multiple queue
  targets produced across namespaces.
- Include namespace results in health/status without exposing prompts or secrets.

## Implement

- Add namespace enumeration dependency/injection and cycle scope selection.
- Refactor activation/cursor loop to process configured/all scope.
- Add bootstrap/backfill policy handling, new-namespace inclusion, deterministic ordering,
  per-scope failure reporting, and stop/pause semantics.
- Preserve existing transaction/receipt/CAS behavior.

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
CONTAINER="vector-pg-b0059-02-$$"
PORT=55440 # choose a unique unused host port for this run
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

- Configured mode processes only N and never reads/activates M.
- All mode processes N and M with independent cursors/receipts.
- Existing records are included under explicit from-sequence bootstrap.
- A failure in one namespace does not advance or corrupt another namespace's cursor.
- Restart resumes each namespace independently without duplicate queue admission.
- Newly created namespace joins the next all-scope cycle under the declared bootstrap policy.
- Empty namespace, disabled definition, unavailable release, and namespace deletion behavior.
- Run fresh PostgreSQL integration tests, focused unit tests, typecheck, build, and diff checks.

## Review

- Confirm activation/cursor keys include namespace and exact definition generation.
- Confirm no namespace gets another namespace's records or cursor.
- Confirm all mode does not serialize agent execution; it only scopes readiness discovery.
- Confirm no habits/module-ID branch is added.

## Commit

`B0059-C03: Process AgentWork readiness across namespace scopes`

## Completion record

Record multi-namespace database identifiers, results, failure isolation, restart evidence,
and commit hash.
