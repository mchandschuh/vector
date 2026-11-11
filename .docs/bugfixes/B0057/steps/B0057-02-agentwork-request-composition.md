---
status: planned
---

# B0057-02 — Compose schemas, prompts, and trusted files for ILlmProvider

## Objective

Carry the exact AgentWork task, system prompt, task schema, output schema, and approved
reference-file descriptors into the `ILlmProvider` request while preserving module-release
and context provenance.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/steps/B0057-01-provider-boundary-and-dependency.md`
- `/home/michael/src/personal/vector/src/core/agentWork/contracts.ts`
- `/home/michael/src/personal/vector/src/core/agentWork/contextPlanner.ts`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowAttemptManifestService.ts`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowContextService.ts`
- `/home/michael/src/personal/vector/src/core/modules/moduleIdentity.ts`
- `/home/michael/src/personal/vector/src/core/modules/NodeModuleLoader.ts`
- `/home/michael/src/github/llm/src/types.ts`
- `/home/michael/src/github/llm/src/prompt.ts`
- `/home/michael/src/github/llm/src/source.ts`

## Design

- Extend the generic AgentWork contribution/descriptor only with serializable, bounded
  metadata needed to construct an LLM request.
- Preserve executable context/prompt factories as trusted module components. The descriptor
  must contain component IDs, schema values/digests, and file-reference metadata, not function
  bodies or arbitrary paths.
- Resolve file references against the exact verified module release or an explicitly approved
  read-only root. Reject traversal, symlink escape, forbidden names, oversized files, invalid
  MIME types, and undeclared files.
- Include the exact context/input digest and selection watermark in task data or request
  provenance so a model cannot be given an unbound prompt.
- Keep `outputSchema` distinct from the provider response envelope. The provider package
  validates the LLM output contract; Vector then validates the AgentWork output contract.

## Implement

- Add the descriptor/component fields and admission validation needed for task schema and
  trusted reference-file declarations.
- Update manifest/request composition to invoke the exact admitted context, system-prompt,
  and prompt components for one claimed attempt.
- Add bounded file resolution/content loading through the provider package's public API or a
  Vector-owned equivalent that preserves the same safety rules.
- Ensure the manifest/digest contains only safe metadata and digests; do not persist rendered
  prompt or file contents.
- Preserve compatibility for definitions that do not declare the new structured-completion
  fields.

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
CONTAINER="vector-pg-b0057-02-$$"
PORT=55432 # choose a unique unused host port for this run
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

- Unit-test descriptor admission for valid/invalid schemas, component IDs, file metadata,
  traversal/symlink/forbidden-file rejection, size/MIME limits, and digest stability.
- Unit-test one exact attempt producing the expected `ILlmProvider` request with one bounded
  task and ordered files.
- Prove a changed target/context/module release changes provenance and cannot reuse the old
  request identity.
- Prove an old Cline-compatible definition remains composable without the new fields.
- Run affected tests, `npm run typecheck`, `npm run build`, and `git diff --check`.

## Review

- Confirm module code cannot select arbitrary host files or escape the verified module source.
- Confirm schema contents are bounded and immutable for the request.
- Confirm task/system prompt/file content is transient and absent from durable receipts/logs.
- Confirm no habits or scoring vocabulary is introduced into core.

## Commit

`B0057-C03: Compose bounded AgentWork requests for ILlmProvider`

## Completion record

### Status

`planned` — no implementation was performed. The prior Act attempt was blocked by contradictory
lifecycle state in the ordered predecessor; that status contradiction is now resolved by restoring
the predecessor's frontmatter to `implemented-unproven`, matching its completion record and
remaining runtime-factory proof gap.

### Prior blocker and resolution

- **Resolved blocker:** `/home/michael/src/personal/vector/.docs/bugfixes/B0057/steps/B0057-01-provider-boundary-and-dependency.md`
  no longer claims `status: completed`; its frontmatter now agrees with the completion record's
  `implemented-unproven` disposition. Commit `75c09518130ad0bc4c0f6cfa7f5f1ec12fce13e5` is
  retained as the historical source of the contradiction.

### Next action

- **Owner:** B0057 task/preparation owner.
- **Action:** rerun the full preflight for this selected step, then implement only the bounded
  B0057-02 request-composition scope if its dependency checks pass. Do not claim B0057-02
  implementation or completion from the prior blocked attempt.

### Validation

- The earlier blocked Act run recorded `git rev-parse --show-toplevel`, branch/status, staged/
  unstaged diff inspection, and branch inspection; repository root was
  `/home/michael/src/personal/vector` on `master`.
- The selected step, B0057 README, B0057 iterator prompt, B0057-01 predecessor, runner sources,
  AgentWork/workflow sources, and public LLM package sources were present and inspected.
- The predecessor contradiction was confirmed by reading its frontmatter/completion record and
  `git log`; the status-only commit is `75c09518130ad0bc4c0f6cfa7f5f1ec12fce13e5`.
- The predecessor frontmatter was restored to `implemented-unproven`, and this step was reset to
  `planned` so its next iterator run starts from the reconciled lifecycle state.
- This corrective update passed frontmatter/lifecycle validation, `git diff --check`, and tracked
  conflict-marker inspection.
- No source implementation, provider call, PostgreSQL operation, Docker operation, focused test,
  typecheck, or build was run because this corrective change only reconciles lifecycle metadata;
  the next B0057-02 implementation run owns those checks.

Provider-backed evidence is not required unless explicitly authorized by the step's operator, and
must not be implied by injected-provider tests.
