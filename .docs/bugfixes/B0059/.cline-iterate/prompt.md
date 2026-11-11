Process exactly the selected Vector bugfix step file.

Step directory:
/home/michael/src/personal/vector/.docs/bugfixes/B0059/steps

Workspace:
/home/michael/src/personal/vector

Implement only the selected B0059 step. Do not process sibling steps, B0057, B0058, B0056
follow-up work, or habits AgentWork. Preparation documentation is committed before the
iterator run; do not modify this prompt or iterator logs.

## Required reading

1. `/home/michael/src/personal/vector/.cline/skills/process/SKILL.md`
2. `/home/michael/src/personal/vector/.cline/skills/bugfixes/SKILL.md`
3. `/home/michael/src/personal/vector/.cline/skills/unit-testing/SKILL.md`
4. `/home/michael/src/personal/vector/.cline/skills/schemas/SKILL.md`
5. `/home/michael/.cline/skills/git/SKILL.md`
6. `/home/michael/src/personal/vector/.docs/bugfixes/B0059/README.md`
7. The selected B0059 step file
8. `/home/michael/src/personal/vector/src/server/agentWorkReadinessCycle.ts`
9. `/home/michael/src/personal/vector/src/core/agentWork/activation.ts`
10. `/home/michael/src/personal/vector/src/core/workflow/`
11. `/home/michael/src/personal/vector/src/core/namespaces/`
12. `/home/michael/src/personal/vector/src/runner/`

The `.docs/current-task/*` files are not required for B0059 and must not be created, read,
refreshed, or modified by the iterator run. The B0059 README, selected step, completion record,
and iterator artifacts are authoritative. Preserve any pre-existing current-task files as
unrelated repository state.

## Execution rules

- Inspect Git status and preserve unrelated changes, especially compose.yaml and iterator
  artifacts.
- Do not create, read, refresh, or modify `.docs/current-task/*`; do not rewrite unrelated
  repository task records. Record selected-step status, evidence, blockers, and completion in
  the B0059 step file and iterator artifacts only.
- Implement only the selected step. Keep namespace mechanics generic and do not add habits or
  any module-ID branch.
- Make configured/all selection explicit. Do not silently default an explicit all request to
  `default`, and do not introduce an unaligned scan-current shortcut.
- Run focused tests and fresh explicit PostgreSQL evidence where required by the step. Inspect
  scoped diffs, run `git diff --check` and conflict-marker checks, stage explicit paths, and
  commit the selected step with its planned subject.
- Record exact blockers/evidence and stop if prerequisites are unavailable.
- Report `Changed`, `Validated`, and `Not proven or blocked` separately.

Run with:

```bash
cline-iterate /home/michael/src/personal/vector/.docs/bugfixes/B0059/steps \
  --files \
  --workspace-root=/home/michael/src/personal/vector \
  --prompt-file=/home/michael/src/personal/vector/.docs/bugfixes/B0059/.cline-iterate/prompt.md
```
