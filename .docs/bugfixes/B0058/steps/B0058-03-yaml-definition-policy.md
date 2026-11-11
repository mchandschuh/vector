---
status: planned
---

# B0058-03 — Load closed AgentWork policy from trusted YAML

## Objective

Define and implement a trusted YAML sidecar format for selecting bounded AgentWork policy
parameters while keeping executable behavior in verified module code.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/steps/B0058-01-trigger-matching-and-source-selection.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/steps/B0058-02-structural-readiness-gates.md`
- `/home/michael/src/personal/vector/src/core/modules/NodeModuleLoader.ts`
- `/home/michael/src/personal/vector/src/core/modules/moduleIdentity.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/AgentWorkDefinitionAdmission.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/contracts.ts`
- `/home/michael/src/personal/vector/src/core/config/configTypes.ts`
- Existing module manifests and profile/AgentWork definitions.

## Design

- Use one explicit trusted module-owned YAML sidecar location and declare it in the verified
  module manifest/source identity.
- Validate a closed versioned schema before admission. Unknown keys, executable values,
  arbitrary paths, credentials, URLs, shell expressions, and unbounded values are rejected.
- YAML may select trigger events/types/predicates, target bounds, structural gates, semantic
  provider identity, freshness, scheduling, bootstrap/namespace scope, profile identity,
  schema artifacts, and reviewed file artifacts.
- YAML may reference only stable component IDs and verified artifacts. It cannot define or
  override executable target/readiness/context/prompt/materializer functions.
- The normalized YAML plus executable component IDs and module release identity must contribute
  to the descriptor digest and activation compatibility check.

## Implement

- Add the YAML schema and parser dependency through the repository's approved package/build
  boundary.
- Add verified artifact declaration/loading and normalized config admission.
- Preserve backward compatibility for existing JS-only definitions during an explicit migration
  period; reject conflicting YAML/JS values rather than choosing silently.
- Add safe configuration inspection/diagnostics without exposing secrets or prompt content.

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
CONTAINER="vector-pg-b0058-03-$$"
PORT=55437 # choose a unique unused host port for this run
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

- Valid YAML loads into a stable descriptor.
- Reject unknown keys, invalid enums/events, duplicate arrays, out-of-range bounds, executable
  values, path traversal, unverified artifacts, digest mismatch, and JS/YAML conflicts.
- Prove reload of the same verified release is idempotent and a changed YAML creates a new
  descriptor/activation identity.
- Synthetic module portability test proves YAML selection works without a core module-ID branch.
- Run schema/module/admission tests, typecheck, build, and diff checks.

## Review

- Confirm YAML is configuration, not an alternate trusted-code execution surface.
- Confirm module source integrity covers the sidecar and referenced artifacts.
- Confirm profile/model selection does not accept credentials or provider secrets.
- Confirm namespace/bootstrap fields are exposed for B0059 but not implemented beyond their
  validated descriptor representation here.

## Commit

`B0058-C04: Add trusted YAML AgentWork policy definitions`

## Completion record

Record the final YAML schema/path, package dependency, provenance rules, negative controls,
portability proof, and commit hash. Do not implement all-namespace processing in this step.
