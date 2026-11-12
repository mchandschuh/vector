---
status: proven
---

# B0057-03 — Connect structured provider results to the fenced worker lifecycle

## Objective

Make one `ILlmProvider` completion produce a bounded normalized AgentWork result that is
validated before trusted materialization and that completes, fails, retries, or expires the
existing lease correctly.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/steps/B0057-01-provider-boundary-and-dependency.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/steps/B0057-02-agentwork-request-composition.md`
- `/home/michael/src/personal/vector/src/runner/AgentWorkerProcess.ts`
- `/home/michael/src/personal/vector/src/runner/WorkerControlClient.ts`
- `/home/michael/src/personal/vector/src/server/workerControlProtocol.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/finalOutput.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/materialization.ts`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowLeaseService.ts`
- `/home/michael/src/personal/vector/src/core/workflow/PostgresWorkflowAttemptRepository.ts`

## Design

- One worker attempt invokes one bounded completion for the exact claimed target.
- Provider success is not materialization authority. The result must pass the provider
  envelope/schema, AgentWork output normalization, trusted definition validation, and trusted
  materialization before the attempt is completed as successful.
- Provider failure, invalid output, context failure, stale lease, and materialization failure
  have distinct bounded dispositions. Do not mark a lease complete merely because the provider
  returned text.
- Heartbeats remain active during provider execution and materialization; all completion,
  failure, release, and retry operations remain token-fenced and idempotent.
- The worker must never accept a result for a different target, definition, module release,
  context digest, or attempt ID.

## Implement

- Add the structured completion path to the worker lifecycle established by B0057-01/02.
- Use the existing final-output normalizer or a generic extension of it; do not duplicate
  JSON-schema validation in a domain-specific worker.
- Connect accepted output to the existing trusted AgentWork validator/materializer interfaces.
- Preserve bounded error mapping and sanitized worker status diagnostics.
- Add compatibility tests for existing Cline/tool attempts and ensure their terminal states
  remain unchanged.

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
CONTAINER="vector-pg-b0057-03-$$"
PORT=55433 # choose a unique unused host port for this run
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
never record the password, raw prompt, or raw provider output.

- Inject provider results for success, provider error, invalid JSON, output-schema failure,
  AgentWork validation rejection, materialization rejection, stale lease, and heartbeat loss.
- Prove exactly one completion/failure operation is recorded for retries of the same attempt.
- Prove an expired lease cannot materialize and a replacement worker can claim/retry safely.
- Prove raw output, task data, files, credentials, and prompts do not appear in durable rows
  or bounded diagnostics.
- Run focused worker/lease/materialization tests, `npm run typecheck`, `npm run build`, and
  applicable fresh PostgreSQL integration tests.

## Review

- Confirm the lease is not completed before trusted materialization succeeds.
- Confirm failed or invalid attempts cannot write domain records.
- Confirm the model has no direct storage, queue, lease, or transaction authority.
- Confirm multiple workers can continue claiming different targets concurrently; this step
  must not introduce global AgentWork serialization.

## Commit

`B0057-C04: Fence ILlmProvider results through AgentWork execution`

## Completion record

### Status

`proven` — the structured provider lifecycle is implemented and validated through deterministic
unit evidence, static checks, and fresh disposable PostgreSQL lease/recovery integration tests.

### Prior iterator failure and resolution

The prior iterator run reported `ACT_OUTCOME_BLOCKED` because the required dependency records
appeared to disagree:

- Before this repair, `.docs/bugfixes/B0057/README.md` said in `## Current status` that
  `B0057-02 through B0057-04 remain planned`.
- `.docs/bugfixes/B0057/steps/B0057-02-agentwork-request-composition.md` has frontmatter
  `status: proven` and is backed by `3331c9d B0057-C03: Compose bounded AgentWork requests for
  ILlmProvider`.
- That preparation repair updated the README to identify B0057-02 as proven and restored this
  step to `planned` for a clean implementation retry. The current Act implementation supersedes
  that historical planned state.

The failure was a documentation consistency issue, not an implementation or test failure. The
dependency is now consistent; B0057-03 remains eligible for its later bounded implementation run.

### Evidence and validation

- Prior iterator evidence: run `20261111_233610` returned `ACT_OUTCOME_BLOCKED` with no source
  implementation, provider call, database operation, or commit.
- Pre-edit Git inspection: branch `master`; only the uncommitted selected-step blocker record was
  present; no staged paths existed.
- Dependency inspection: B0057-01 and B0057-02 step frontmatter read `status: proven`.
- README inspection after this repair: B0057-02 is described as proven; B0057-03 and B0057-04 are
  described as planned.
- Commit-subject uniqueness inspection: no existing commit uses
  `B0057-C04: Fence ILlmProvider results through AgentWork execution`.
- That prior documentation-only repair intentionally ran no source implementation, provider call,
  PostgreSQL operation, Docker operation, focused test, typecheck, build, or lint command. The
  current implementation and validation evidence are recorded below.

### B0057-03 implementation evidence

- Added `StructuredAgentWorkerExecutor` under `src/runner/` as the injected structured-completion
  lifecycle boundary. It calls the public `ILlmProvider` adapter, reuses the generic final-output
  normalizer, checks exact attempt/target/context/definition/module/profile/schema provenance, keeps
  a heartbeat loop active during provider and materialization work, and maps provider/lease/output/
  materialization outcomes to bounded worker dispositions.
- Extended `AgentWorkMaterializationRequest` with an injected lease assertion and current-capability
  accessor. `AgentWorkFinalOutputService` now rechecks the lease before trusted validation and again
  before question routing/materialization. Mutations are heartbeat-fenced before execution.
- Extended `AgentWorkerProcess` with an optional injected structured executor. Structured attempts
  complete only after materialization, fail only for bounded non-lease failures, preserve
  `executed-not-recorded` for uncertain materialization execution, and do not issue a second fail
  operation after heartbeat/stale-lease loss.
- Preserved the existing Cline path when no structured executor is injected. Runtime-factory
  structured mode remains explicit and requires an injected structured runtime factory; ordinary
  environment-only configuration still fails closed rather than silently changing Cline semantics.
- Added focused regression tests for structured-vs-Cline path selection, lease-loss fencing,
  provenance rejection, provider failure before materialization, lease revalidation, and trusted
  materialization ordering.

### Final validation evidence

- `npx vitest run tests/unit/runner/AgentWorkerProcess.test.ts tests/unit/runner/AgentLlmProviderAdapter.test.ts tests/unit/runner/StructuredAgentWorkerExecutor.test.ts tests/unit/agentWork/AgentWorkFinalOutput.test.ts tests/unit/agentWork/AgentWorkMaterialization.test.ts tests/unit/workflow/WorkflowRunnerControlService.test.ts tests/unit/workflow/WorkflowLeaseService.test.ts tests/unit/workflow/PostgresWorkflowAttemptRepository.test.ts --reporter=dot`: passed 8 files and 28 tests.
- `npm run typecheck`: passed.
- `npm run build -- --pretty false`: passed.
- `npm run lint -- --no-fix`: passed.
- `git diff --check`: passed.
- Fresh disposable PostgreSQL fixture using image `vector-postgres:pg17-age-1.6.0-pgvector-0.8.2`,
  explicit host/port/database/user/password/SSL arguments, `npm run prepare:test-db`, and the
  focused integration command `npx vitest run tests/integration/workflowAttemptLeaseStorage.integration.test.ts tests/integration/workflowContextBundleStorage.integration.test.ts --reporter=dot`: passed 2 files and 5 tests. The fixture container was removed; its root-owned temporary data directory required a privileged image cleanup and was then verified absent.
- The fresh PostgreSQL evidence proves stale-token rejection/read-after-rejection, idempotent
  completion, expired-lease reclamation/replacement claim, deterministic lease storage, and safe
  context-bundle persistence. It does not claim provider-backed materialization persistence.

### Next action

- **Owner:** B0057-04 integration and recovery operator.
- **Action:** consume the structured worker lifecycle and run the remaining fresh worker/provider-
  injected recovery, redaction, restart, duplicate-completion, and teardown gate. Do not add habits
  behavior in B0057-03.

### Non-claims

No live provider call or completed domain-specific AgentWork materializer is claimed. The structured
runtime factory still requires an explicitly injected runtime resolver/provider assembly; no
environment-only structured provider is constructed. No habits materializer was added.

### Commit

`B0057-C04: Fence ILlmProvider results through AgentWork execution`
