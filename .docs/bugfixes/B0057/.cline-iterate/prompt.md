Process exactly the selected Vector bugfix step file.

Step directory:
/home/michael/src/personal/vector/.docs/bugfixes/B0057/steps

Workspace:
/home/michael/src/personal/vector

The iterator invokes this prompt once per Markdown file in natural order. The selected step
file is injected as the current target. Implement only that selected B0057 step; do not process
sibling steps or begin B0058, B0059, B0056 follow-up, or habits work.

Preparation documentation for B0057 is complete and already committed. Do not repeat or rewrite
preparation commits; implement only the selected step's remaining scope and commit its validated
work with the exact subject recorded in that step.
Do not modify this prompt or iterator logs. Preserve unrelated worktree changes, including
compose.yaml and any pre-existing untracked iterator artifacts.

## Required reading

1. `/home/michael/src/personal/vector/.cline/skills/process/SKILL.md`
2. `/home/michael/src/personal/vector/.cline/skills/bugfixes/SKILL.md`
3. `/home/michael/src/personal/vector/.cline/skills/unit-testing/SKILL.md`
4. `/home/michael/src/personal/vector/.cline/skills/schemas/SKILL.md`
5. `/home/michael/src/personal/vector/.cline/skills/git/SKILL.md`
6. `/home/michael/src/personal/vector/.docs/bugfixes/B0057/README.md`
7. The selected B0057 step file
8. `/home/michael/src/personal/vector/src/runner/AgentWorkerRuntimeFactory.ts`
9. `/home/michael/src/personal/vector/src/runner/AgentWorkerProcess.ts`
10. `/home/michael/src/personal/vector/src/runner/ClineAdapter.ts`
11. `/home/michael/src/personal/vector/src/core/agentWork/`
12. `/home/michael/src/personal/vector/src/core/workflow/`
13. `/home/michael/src/github/llm/src/types.ts`
14. `/home/michael/src/github/llm/src/index.ts`

The `.docs/current-task/*` files are not required for B0057 and must not be created, read,
refreshed, or modified by the iterator run. The B0057 README, selected step, completion record,
and iterator artifacts are authoritative. Preserve any pre-existing current-task files as
unrelated repository state.

If any required document or dependency is missing, contradictory, or materially ambiguous,
stop and record the exact blocker before implementation.

## Execution rules

- Inspect Git status and all staged/unstaged diffs before editing.
- Do not create, read, refresh, or modify `.docs/current-task/*`; do not overwrite unrelated
  repository task records. Record selected-step status, evidence, blockers, and completion in
  the B0057 step file and iterator artifacts only.
- Implement only the selected step's bounded scope.
- Use injected providers for deterministic tests. Do not make a live provider call without
  explicit authorization.
- Keep credentials, raw prompts, raw provider output, and private context out of commits,
  logs, manifests, fixtures, and durable database state.
- Run the exact focused tests and validation named by the selected step, then inspect status,
  scoped diff, `git diff --check`, and conflict markers.
- Stage explicit paths only and commit the selected step using its unique planned commit subject;
  do not reuse a subject already present in Git history.
- If a prerequisite or infrastructure failure blocks completion, record command/output/owner/
  next action and leave the step uncommitted.
- Report separate `Changed`, `Validated`, and `Not proven or blocked` sections.

Run file mode with:

```bash
cline-iterate /home/michael/src/personal/vector/.docs/bugfixes/B0057/steps \
  --files \
  --workspace-root=/home/michael/src/personal/vector \
  --prompt-file=/home/michael/src/personal/vector/.docs/bugfixes/B0057/.cline-iterate/prompt.md
```
