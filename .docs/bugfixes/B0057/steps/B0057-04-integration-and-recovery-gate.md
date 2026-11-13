---
status: blocked
---

# B0057-04 — Prove ILlmProvider worker integration and recovery

## Objective

Run the complete B0057 integration/recovery gate and repair only defects introduced by the
ILlmProvider execution path.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/.cline-iterate/prompt.md`
- All preceding B0057 step files and their completion records.
- B0053 worker/control/recovery evidence and the current B0056 prerequisite status.

## Design

Use a fresh disposable PostgreSQL database with explicit connection arguments. Separate
provider-injected evidence from live-provider evidence. Live provider calls require explicit
operator authorization and must use bounded prompts, no credentials in artifacts, and teardown
of all generated records.

## Implement

- Repair only B0057 regressions discovered by the gate.
- Update the B0057 dossier and affected step completion records with exact evidence.
- Do not begin B0058/B0059, habits work, or unrelated B0056 remediation from this step.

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
CONTAINER="vector-pg-b0057-04-$$"
PORT=55434 # choose a unique unused host port for this run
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
never record credentials, raw prompts, raw provider responses, or generated records.

- Full affected unit/module suite.
- Typecheck, lint, build, and worker-image/build validation.
- Fresh PostgreSQL worker claim/context/provider-result/materialization path with injected
  provider.
- Lease-expiry/replacement-worker/retry/idempotency/teardown evidence.
- Live-provider evidence only when authorized; record only bounded receipt metadata.
- Secret, prompt, raw-response, and conflict-marker review.

## Review

- Every B0057 requirement is either proven at the correct tier or has a named blocker/owner.
- Existing Cline compatibility is explicit and tested.
- No habits implementation or YAML readiness/namespace work is hidden in this gate.

## Commit

`B0057-C05: Prove ILlmProvider worker integration and recovery`

## Completion record

This Act attempt did not begin implementation because the pre-implementation authority/dependency
gate failed. The B0057 authority contradiction was resolved by the status-record reconciliation
commit that records B0057-03 as proven; the attempt remains blocked by the unresolved B0056
prerequisite boundary. No source, test, audit, dependency, image, database, prompt, iterator-log,
or `.docs/current-task/*` file was changed.

### Resolved preflight finding

- **B0057-04-A — resolved contradictory B0057 authority record:** the B0057 README now records
  B0057-03 as `proven`, matching the authoritative B0057-03 step and commit `B0057-C04: Fence
  ILlmProvider results through AgentWork execution` (`8569a7e`).

### Remaining blocker

- **B0057-04-B — unresolved overlapping B0056 prerequisite:** B0056 remains
  `## STATUS: IN_PROGRESS`; its README says the strict aggregate is unproven and later generic
  Workflow/AgentWork implementation steps must not begin until the baseline/gates are repaired.
  B0057-04's required PostgreSQL worker/context/lease/materialization gate exercises the same
  generic contracts that B0056 is migrating, so the prerequisite boundary is materially
  ambiguous. **Owner:** B0056 owner together with the B0057 preparation/record owner. **Next
  action:** explicitly record whether B0057-04 is authorized to validate the current contracts
  before B0056, or wait until the applicable B0056 gate is proven; then rerun the complete
  dependency preflight.

### Preflight evidence

- `GIT_PAGER=cat PAGER=cat git --no-pager status --short --branch` — passed; clean `master`
  worktree before the status update.
- `GIT_PAGER=cat PAGER=cat git --no-pager diff --stat` and
  `GIT_PAGER=cat PAGER=cat git --no-pager diff --cached --stat` — passed; no pre-existing
  staged or unstaged changes before the status update.
- Required B0057 README, selected step, preceding B0057 steps, B0053 worker/recovery record,
  B0056 README, runner/core Workflow/AgentWork sources, tests, and public `llm` API were
  available and inspected.
- `B0057-C05: Prove ILlmProvider worker integration and recovery` is not present in Git
  history.
- No focused tests, PostgreSQL fixture, provider call, build, image build, or integration audit
  was run because the authority/dependency gate failed before implementation.

### Next action and commit disposition

Resolve the remaining B0057-04-B prerequisite decision, rerun the required preflight, and only
then change this step to `active` before any scoped implementation. This blocked attempt has no
implementation commit; the planned `B0057-C05: Prove ILlmProvider worker integration and recovery`
commit remains uncreated. The B0057 README status must not be promoted while this step is blocked.
