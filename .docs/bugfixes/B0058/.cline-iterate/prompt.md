Process exactly the selected Vector bugfix step file.

Step directory:
/home/michael/src/personal/vector/.docs/bugfixes/B0058/steps

Workspace:
/home/michael/src/personal/vector

Implement only the selected B0058 step. Do not process sibling steps, B0057, B0059, B0056
follow-up work, or habits AgentWork. Preparation documentation is committed before the
iterator run; do not modify this prompt or iterator logs.

## Required reading

1. `/home/michael/src/personal/vector/.cline/skills/process/SKILL.md`
2. `/home/michael/src/personal/vector/.cline/skills/bugfixes/SKILL.md`
3. `/home/michael/src/personal/vector/.cline/skills/unit-testing/SKILL.md`
4. `/home/michael/src/personal/vector/.cline/skills/domain-module-development/SKILL.md`
5. `/home/michael/src/personal/vector/.cline/skills/schemas/SKILL.md`
6. `/home/michael/.cline/skills/git/SKILL.md`
7. `/home/michael/src/personal/vector/.docs/bugfixes/B0058/README.md`
8. The selected B0058 step file
9. `/home/michael/src/personal/vector/src/core/agentWork/`
10. `/home/michael/src/personal/vector/src/core/workflow/`
11. Representative providers under `/home/michael/src/personal/vector/modules/sdlc/src/`

The `.docs/current-task/*` files are not required for B0058 and must not be created, read,
refreshed, or modified by the iterator run. The B0058 README, selected step, completion record,
and iterator artifacts are authoritative. Preserve any pre-existing current-task files as
unrelated repository state.

## Execution rules

- Inspect and preserve unrelated worktree changes.
- Do not create, read, refresh, or modify `.docs/current-task/*`; do not rewrite unrelated
  repository task records. Record selected-step status, evidence, blockers, and completion in
  the B0058 step file and iterator artifacts only.
- Keep common structural mechanics in `src/core` and semantic vocabulary in modules.
- Do not infer or fabricate semantic readiness from a record event.
- Treat YAML as closed, trusted configuration only; never execute YAML values.
- Run focused tests and required database/build/audit checks, inspect scoped diffs, run
  `git diff --check` and conflict-marker checks, stage explicit paths, and commit the selected
  step using its planned commit subject.
- Record exact blockers/evidence and stop if a prerequisite is unavailable.
- Report `Changed`, `Validated`, and `Not proven or blocked` separately.

Run with:

```bash
cline-iterate /home/michael/src/personal/vector/.docs/bugfixes/B0058/steps \
  --files \
  --workspace-root=/home/michael/src/personal/vector \
  --prompt-file=/home/michael/src/personal/vector/.docs/bugfixes/B0058/.cline-iterate/prompt.md
```
