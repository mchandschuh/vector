---
status: planned
---

# B0059-01 — Define namespace scope and bootstrap contracts

## Objective

Define validated generic DTOs for configured/all namespace scope and explicit activation
bootstrap without changing domain semantics or silently scanning current state.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0059/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/src/core/agentWork/activation.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/contracts.ts`
- `/home/michael/src/personal/vector/src/server/agentWorkReadinessCycle.ts`
- `/home/michael/src/personal/vector/src/core/namespaces/NamespaceService.ts`
- `/home/michael/src/personal/vector/src/core/modules/moduleIdentity.ts`
- B0058's normalized YAML policy contract, when B0058 is proven.

## Design

- Add a domain-neutral scope union: configured exact namespace or all namespaces.
- Require explicit bootstrap mode and validate non-negative bounded sequence values.
- Include normalized scope/bootstrap identity in descriptor/activation compatibility and safe
  diagnostics.
- Preserve existing configured single-namespace behavior as an explicit compatibility mode.
- Reject ambiguous values, configured-without-namespace, all-with-namespace if the format is
  closed to that combination, negative/unsafe sequences, and implicit scan-current.

## Implement

- Add contracts/validation and configuration mapping at the narrowest generic boundaries.
- Define how runtime environment/configuration and trusted YAML precedence is resolved and
  documented. Do not allow an environment value to silently override a persisted trusted
  definition identity.
- Add activation request/bootstrap fields needed by later cycle work without implementing
  enumeration yet.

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
CONTAINER="vector-pg-b0059-01-$$"
PORT=55439 # choose a unique unused host port for this run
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

- Valid configured/all policies and bootstrap modes.
- Invalid/missing scope and sequence values.
- Stable scope/configuration digests and activation identity changes.
- Backward compatibility for existing explicit namespace callers.
- Typecheck, focused tests, build, and diff checks.

## Review

- Confirm no default namespace fallback masks an explicit all/configured choice.
- Confirm no current-graph scan is introduced without a journal-aligned bootstrap contract.
- Confirm this step does not add habits vocabulary or module-ID branches.

## Commit

`B0059-C02: Define configured and all namespace AgentWork scope`

## Completion record

Record exact DTO/config decisions, tests, compatibility notes, and commit hash.
