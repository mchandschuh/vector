---
status: planned
---

# B0058-01 — Centralize common AgentWork event matching

## Objective

Move deterministic AgentWork event matching and source-reference selection into a reusable
core service while preserving the exact current journal semantics and definition bounds.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/src/core/agentWork/batchCoordinator.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/contracts.ts`
- `/home/michael/src/personal/vector/src/core/journal/GraphChangeJournal.ts`
- `/home/michael/src/personal/vector/src/server/agentWorkReadinessCycle.ts`
- `/home/michael/src/personal/vector/src/core/storage/RecordService.ts`
- Representative SDLC AgentWork definitions and target providers.

## Design

- Match only the event kinds explicitly declared by the definition.
- Preserve the fact that version 1 emits `record-created` only and later versions emit
  `record-version-created` only.
- Apply logical-type and predicate filters before provider invocation.
- Produce exact, namespace-qualified source refs, deduplicate deterministically, enforce
  `maxTargetsPerSourceChange`, and construct stable source idempotency keys.
- Keep custom target discovery as an explicit trusted extension for domains whose source refs
  cannot be derived from the changed record/relationship alone.

## Implement

- Add a domain-neutral matcher/source-selector contract and core implementation.
- Refactor `AgentWorkReadinessCycle`/discovery planning to use it.
- Preserve the existing descriptor compatibility shape while allowing later B0058 YAML loading.
- Add no semantic readiness decisions and no module-ID branches.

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
CONTAINER="vector-pg-b0058-01-$$"
PORT=55435 # choose a unique unused host port for this run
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

- Record-created version 1 matches only `record-created`.
- Record-version-created version 2+ matches only its event.
- Relationship predicate filtering, namespace filtering, logical-type filtering, source
  deduplication, max-target bounds, and stable idempotency keys.
- Negative tests for malformed refs, unsupported events, cross-namespace sources, and custom
  discovery overrun.
- Run focused AgentWork tests, typecheck, build, and `git diff --check`.

## Review

- Confirm no duplicate synthetic version-1 event is emitted.
- Confirm modules still own custom source semantics.
- Confirm a matcher cannot queue a target without the normal readiness/projection path.

## Commit

`B0058-C02: Centralize common AgentWork event matching`

## Completion record

Record exact tests, compatibility findings, and commit hash. Do not add YAML parsing or
semantic readiness in this step.
