---
status: planned
---

# B0058-02 — Add reusable structural readiness gates

## Objective

Provide core structural readiness gates that fail closed on invalid exact targets/inputs
without replacing module-owned semantic readiness providers.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/steps/B0058-01-trigger-matching-and-source-selection.md`
- `/home/michael/src/personal/vector/src/core/workflow/contracts.ts`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowReadinessService.ts`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowLeaseService.ts`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowReconciliationService.ts`
- Existing SDLC readiness providers under `/home/michael/src/personal/vector/modules/sdlc/src/`.

## Design

Core structural gates may verify exact target resolution, logical type, provider identity,
namespace scope, exact input resolution, freshness/current-target policy, digest/provenance
completeness, and scheduling-envelope validity. They may return `unverifiable`, `stale`, or
`blocked` with deterministic reason codes.

The module provider remains the authority for domain semantic outcomes. The composition order
must make stale/invalid structural input fail closed before queue admission, and must recheck
the final target/readiness identity during claim.

## Implement

- Add a reusable structural gate interface and core composition service.
- Refactor `WorkflowReadinessService`/reconciliation/claim revalidation to use the gates
  without duplicating target identity checks.
- Preserve exact provider/evaluator/policy/input digests and reason refs.
- Keep existing outcome compatibility until B0056's generic migration has a proven replacement.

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
CONTAINER="vector-pg-b0058-02-$$"
PORT=55436 # choose a unique unused host port for this run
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

- Missing target, wrong logical type, provider mismatch, unresolved exact input, namespace
  mismatch, stale target, invalid digest, and invalid schedule fail closed.
- A structurally valid target still requires the module semantic provider before `auto-dispatch`.
- Claim revalidation rejects changed target/input digests.
- Existing representative SDLC providers retain their expected outcomes and reason ordering.
- Run focused Workflow/AgentWork tests, typecheck, build, and applicable PostgreSQL tests.

## Review

- Confirm no core code knows `sdlc`, `habits`, `work-item`, `score`, or another module ID.
- Confirm structural gates cannot grant approval, human answers, evidence, or domain readiness.
- Confirm existing leases and idempotency remain authoritative.

## Commit

`B0058-C03: Add generic AgentWork structural readiness gates`

## Completion record

Record gate matrix, outcome compatibility, tests, database evidence, limitations, and commit
hash. Do not introduce YAML or namespace scope in this step.
