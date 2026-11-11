# B0027 — Include complete selected-facade schemas in agent system prompts
## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Repair the model-facing agent contract so the effective Cline system prompt contains
the complete JSON Schemas for the entire attempt-scoped API facade that the agent can
call. The contract is manifest-bounded: the prompt must include every selected
operation and the generic facade-help operation, while never exposing an unselected
operation catalog.

## Defect and root-cause classification

The trusted descriptor and selected attempt manifest already preserve request and
result schemas, schema digests, static prompt fragments, and bounded documentation.
`ClineAdapter` currently exposes request schemas through SDK `extraTools[].inputSchema`
and exposes prose guidance through `help(command)`, but its effective system prompt
only concatenates the profile prompt and transient task prompt. It therefore omits the
complete result contracts and does not provide a prompt-local, deterministic schema
contract for the full selected facade.

This is a model-facing contract defect at the prompt/transport boundary. Host-side
schema, authorization, lease, session, output, and authority validation already exists
and remains authoritative.

## Scope

- Add a deterministic, bounded prompt renderer for the selected manifest facade.
- Render the exact trusted request and result schemas without reconstructing or
  weakening their constraints.
- Render the generic `agent.facade.help@1` request, success-result, and expected-failure
  schemas.
- Render the shared expected-failure envelope for selected operations.
- Wire the renderer into the Cline system prompt before provider session creation.
- Preserve SDK tool schemas and independent host validation from the same manifest data.
- Add focused unit coverage and a provider-free strict audit for completeness,
  determinism, selected-only visibility, and prompt-size bounds.

## Explicit non-goals

- No generalized module/API catalog or unselected-operation disclosure.
- No new persistence, migration, module-private DDL, or authority surface.
- No credentials, lease tokens, executor closures, raw workspace data, or unrestricted
  transcripts in the prompt.
- No replacement of host-side Ajv validation with model-facing instructions.
- No live-provider claim; provider-backed workflow completion remains owned by its
  existing audit paths.
- No change to the generic facade's authority, cleanup, heartbeat, or failure semantics.

## Dependencies and ownership

- Existing selected-manifest projection:
  `/home/michael/src/personal/vector/src/core/workflow/WorkflowAttemptManifestService.ts`.
- Existing generic facade schemas and bounded failure envelope:
  `/home/michael/src/personal/vector/src/core/agentTools/AgentToolFacade.ts`.
- Existing Cline execution boundary:
  `/home/michael/src/personal/vector/src/runner/ClineAdapter.ts`.
- Existing process contract requires relevant JSON Schemas in the effective prompt and
  selected-only visibility: `/home/michael/src/personal/vector/.cline/skills/process/SKILL.md`.
- B0024 remains the predecessor facade documentation repair; B0027 does not reopen its
  terminal-controller or provider-backed P9-76 work.

## Numbered commit plan

1. [Record the defect and implementation contract](steps/B0027-01-record-and-design.md)
2. [Implement the selected-facade schema prompt renderer](steps/B0027-02-schema-prompt-composer.md)
3. [Wire Cline and add regression/audit coverage](steps/B0027-03-adapter-and-regression-tests.md)
4. [Validate and close the bounded repair](steps/B0027-04-validation-and-closure.md)

| Commit | Purpose and observable outcome | Affected files/components | Required validation | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Record reproduction, root cause, boundaries, acceptance criteria, and implementation design before source edits. | B0027 README/steps; current-task dossier | documentation review; `git diff --check` | `B0027-C1: Record complete selected-facade prompt schema defect` |
| C2 | Add deterministic bounded serialization of selected operation and generic facade schemas. | `src/core/agentTools/AgentFacadePrompt.ts`; related facade exports/tests as needed | focused composer tests; typecheck; `git diff --check` | `B0027-C2: Render complete selected facade schemas for agents` |
| C3 | Include the rendered contract in Cline startup and prove selected-only visibility, exact schema fidelity, and size rejection. | `src/runner/ClineAdapter.ts`; Cline/composer tests; strict audit script and package script | focused Vitest; strict provider-free audit; typecheck; syntax; `git diff --check` | `B0027-C3: Bind complete facade schemas to Cline prompts` |
| C4 | Record final evidence, limitations, and honest bugfix status after final inspection. | B0027 step/README; current-task dossier | final focused checks; audit; typecheck; diff/status inspection | `B0027-C4: Validate complete selected-facade prompt contract` |

## Acceptance criteria

- Every selected operation's exact request and result schemas appear in the effective
  system prompt.
- The generic facade-help request, success-result, and expected-failure schemas appear
  in the effective system prompt.
- Selected operation order and schema serialization are deterministic.
- Unselected operation IDs, descriptions, fragments, and schemas do not appear.
- Prompt construction fails closed when the bounded prompt limit is exceeded.
- Existing SDK input schemas and independent host-side validation remain unchanged.
- Focused unit and strict provider-free audit evidence pass after the final source change.

## Status

The defect was reproduced by inspecting the clean baseline and observing that the
adapter's effective prompt contained only the profile and transient prompt while schema
objects were supplied only through SDK tool metadata. C1–C3 implemented the bounded
renderer, Cline wiring, focused regressions, strict provider-free audit, and active
design/manifest updates. C4 records final evidence below; no live-provider evidence is
required or claimed for this contract-only repair.

## Completion evidence

- `1982656` — intake/design and numbered commit plan.
- `af15275` — deterministic selected-facade renderer and composer tests.
- `79235c0` — Cline wiring, adapter regressions, strict audit, package command, and
  selected-only startup assertions.
- Final closure documentation commit is the terminal B0027 commit in Git history.

## Validation contract and outcome

```text
Focused Cline/composer/facade/manifest suite: 6 files, 31 tests passed.
Strict B0027 audit: COMPLETE_SELECTED_SCHEMAS, SELECTED_ONLY_VISIBILITY, and
  FAIL_CLOSED_PROMPT_BOUND all proven.
Typecheck: passed.
Audit syntax check: passed.
Lint: passed; npm emitted an informational log-path message after the successful run.
Audit manifest check: passed after B0027 owner registration.
Git whitespace check: passed.
Broader affected test command: 3 files, 13 tests passed; the glob did not collect
  every runner file, so the exact six-file C3 suite remains the authoritative focused
  evidence.
```

The evidence is provider-free and proves prompt construction, selected-only visibility,
schema fidelity, and pre-session size rejection. It does not prove provider/model
compatibility or live-agent task completion.
