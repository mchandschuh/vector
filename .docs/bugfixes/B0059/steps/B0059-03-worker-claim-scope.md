---
status: planned
---

# B0059-03 — Fence worker pulls to configured or all namespaces

## Objective

Expose namespace scope in worker registration/claim and enforce it in durable queue selection
so a configured worker cannot broaden itself to all namespaces.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/steps/B0059-01-namespace-scope-and-bootstrap-contract.md`
- `/home/michael/src/personal/vector/src/core/workflow/contracts.ts`
- `/home/michael/src/personal/vector/src/core/workflow/PostgresWorkflowAttemptRepository.ts`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowRunnerControlService.ts`
- `/home/michael/src/personal/vector/src/server/workerControlProtocol.ts`
- `/home/michael/src/personal/vector/src/runner/PullWorker.ts`
- `/home/michael/src/personal/vector/src/runner/WorkerControlClient.ts`
- Existing workflow worker registration migrations/tests.

## Design

- Normalize worker scope at registration and bind it to registration generation/digest.
- Configured scope adds an exact `target_namespace` queue predicate.
- All scope intentionally omits that predicate but remains limited by active worker profile,
  capabilities, leases, and exact target revalidation.
- Claim requests cannot widen a configured registration or select a namespace outside its
  registered scope.
- Keep multiple workers and multiple namespaces concurrently claimable; existing target/lease
  uniqueness and `FOR UPDATE SKIP LOCKED` remain the duplicate authority.

## Implement

- Extend generic worker registration/claim DTOs, persistence, manifests, and HTTP protocol with
  namespace scope and scope digest.
- Add migration/index/query changes required for claim filtering and registration provenance.
- Update `PullWorker` and worker runtime configuration to select configured/all explicitly.
- Keep scope policy generic and do not add domain module branches.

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
CONTAINER="vector-pg-b0059-03-$$"
PORT=55441 # choose a unique unused host port for this run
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

- Configured worker claims only its namespace.
- Attempted scope widening is rejected.
- All worker claims across namespaces remain possible.
- Two workers claim different exact targets concurrently.
- Same target duplicate claim remains rejected/idempotent.
- Registration replacement/stale generation/lease expiry preserves scope fencing.
- Run fresh PostgreSQL workflow lease/worker integration tests, protocol tests, typecheck,
  build, and diff checks.

## Review

- Confirm claim filtering is durable SQL authority, not process-local filtering.
- Confirm scope digest does not contain credentials or prompts.
- Confirm an all-scope worker is an explicit operator choice and not a fallback.
- Confirm this step does not impose one-at-a-time AgentWork execution.

## Commit

`B0059-C04: Fence worker claims to namespace scope`

## Completion record

Record migration, SQL claim tests, protocol evidence, concurrency/recovery results, and commit
hash.
