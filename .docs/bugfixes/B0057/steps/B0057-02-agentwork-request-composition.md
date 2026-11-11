---
status: proven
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

`proven` — the bounded request-composition implementation is complete, focused deterministic
tests pass, the affected unit suite passes, and typecheck/lint/build/diff validation pass. The
selected step passed its authority and dependency gates; B0057-01 is `proven`, the authoritative
Git skill is `/home/michael/.cline/skills/git/SKILL.md`, and the selected step was transitioned
from `planned` to `active` before source changes.

### Prior blocker and resolution

- **Resolved preparation issue:** The B0057 prompt previously required the nonexistent path
  in a repository-local Git-skill location. It now references the existing
  authoritative skill at `/home/michael/.cline/skills/git/SKILL.md`, without copying or modifying
  the external skill file.
- The required-reading gate was repaired before this implementation run; no preparation commit
  was repeated.

### Prior dependency finding

The earlier predecessor lifecycle contradiction is not present in the current checkout:
B0057-01 frontmatter currently reads `status: proven`, and its completion record documents the
same status. This run did not modify the predecessor or any sibling step.

### Validation

- `GIT_PAGER=cat PAGER=cat git --no-pager rev-parse --show-toplevel`: passed; root is
  `/home/michael/src/personal/vector`.
- `GIT_PAGER=cat PAGER=cat git --no-pager status --short --branch`: passed; branch is `master`
  and the worktree was clean before this scoped status update.
- Required-document check: `test -f /home/michael/.cline/skills/git/SKILL.md` passed; this is the
  authoritative Git skill path supplied by the operator.
- Selected-step preflight: frontmatter was present with scalar `status: planned`; it was changed
  to `active` before source edits and is now `proven` after final validation.
- Dependency check: B0057-01 frontmatter currently reads `status: proven`; no sibling file was
  modified.
- Staged and unstaged diffs were inspected before editing. No source implementation, provider
  call, PostgreSQL operation, Docker operation, focused test, typecheck, or build was run because
  this correction only repaired preparation references and lifecycle metadata; B0057-02 owns
  those checks during its next implementation run.
- The selected-step diff passed `git diff --check`; tracked conflict-marker inspection found no
  markers.
- Act preflight again passed on the clean `master` worktree before implementation. The selected
  step was the only step changed; `.docs/current-task/*`, the iterator prompt/logs, sibling steps,
  and unrelated files were not read or modified.
- `npm run typecheck`: passed after the final implementation edit.
- `npm run lint -- --no-fix`: passed after the final implementation edit.
- Focused first run exposed an existing adapter-call expectation mismatch after adding optional
  public `CompletionOptions`; the adapter was corrected to preserve the original one-argument
  call when no configuration root is supplied.
- Final focused request/admission/context/provider suite:
  `npx vitest run tests/unit/agentWork/AgentWorkRequestComposition.test.ts
  tests/unit/agentWork/AgentWorkDefinitionAdmission.test.ts
  tests/unit/agentWork/AgentWorkContextPlanner.test.ts
  tests/unit/runner/AgentLlmProviderAdapter.test.ts --reporter=dot` — passed 4 files and 20 tests.
- Expanded affected AgentWork/runner/manifest suite:
  `npx vitest run tests/unit/agentWork tests/unit/runner/AgentLlmProviderAdapter.test.ts
  tests/unit/workflow/WorkflowAttemptManifestService.test.ts --reporter=dot` — passed 9 files and
  38 tests.
- `npm run build -- --pretty false`: passed.
- Final `git diff --check` and tracked conflict-marker inspection: passed.
- Broad unit suite:
  `npx vitest run tests/unit --exclude 'tests/unit/**/*.integration.test.ts' --reporter=dot` —
  passed 344 files and 1,677 tests.

### Implementation evidence

- Added optional bounded structured-completion declarations to AgentWork contribution and
  descriptor contracts. Admission validates task-schema compilation, file bounds, MIME/path
  metadata, duplicate declarations, and deep-freezes admitted metadata.
- Added `AgentWorkProviderRequestComposer`, which invokes the admitted system-prompt/task
  components, validates task data against the admitted task schema, serializes the AgentWork
  output schema, resolves ordered files under an injected approved root, and emits only safe
  provenance/digests alongside the transient public `LlmRequest`.
- Added Vector-owned file-boundary checks for traversal, absolute paths, forbidden names,
  symlinks, root escape, non-regular files, MIME/image signatures, and size limits.
- Extended the existing provider adapter to pass an optional public `CompletionOptions` root
  while preserving the old one-argument provider call when no root is present.
- Added deterministic unit coverage for success, ordered schemas/files, identity changes,
  legacy-definition compatibility boundary, traversal/symlink/size rejection, and admission
  rejection.

### Commit and completion

- **Owner:** B0057-02 implementation operator.
- **Action:** stage only the explicit implementation, test, and selected-step paths; inspect the
  staged diff and checks; create the exact commit `B0057-C03: Compose bounded AgentWork requests
  for ILlmProvider`; then verify the commit hash, committed paths, final worktree, and this
  selected-step status.

Provider-backed evidence is not required unless explicitly authorized by the step's operator, and
must not be implied by injected-provider tests.
