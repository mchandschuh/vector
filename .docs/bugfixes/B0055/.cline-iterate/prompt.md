Process exactly the selected Vector B0055 step under the mode supplied by the invoking controller.

Repository:
/home/michael/src/personal/vector

Bugfix directory:
/home/michael/src/personal/vector/.docs/bugfixes/B0055

Step directory:
/home/michael/src/personal/vector/.docs/bugfixes/B0055/steps

The B0055 preparation commit `61c65f9a` is already complete. Do not recreate the
B0055 README, preparation step, or preparation dossier contract. Implement only the
selected step injected by `cline-iterate`; do not process sibling, ancestor, or
future steps.

## Invocation modes

When a decomposer-controller contract is appended, perform classification/decomposition
only and do not edit, stage, or commit files. Otherwise implement the selected atomic
step completely, including its required tests, evidence, dossier updates, and the exact
commit subject declared by the step.

## Required reading

Before planning or changing anything, read all of the following:

1. `/home/michael/src/personal/vector/.cline/skills/process/SKILL.md`
2. `/home/michael/src/personal/vector/.cline/skills/bugfixes/SKILL.md`
3. `/home/michael/src/personal/vector/.cline/skills/unit-testing/SKILL.md`
4. `/home/michael/src/personal/vector/.cline/skills/domain-module-development/SKILL.md`
5. `/home/michael/src/personal/vector/.cline/skills/schemas/SKILL.md`
6. `/home/michael/src/personal/vector/.docs/bugfixes/B0055/README.md`
7. The selected B0055 step file injected by `cline-iterate`
8. `/home/michael/src/personal/vector/.docs/current-task/todo.md`
9. `/home/michael/src/personal/vector/.docs/current-task/notes.md`
10. `/home/michael/src/personal/vector/.docs/current-task/review.md`
11. `/home/michael/src/personal/vector/src/core/modules/domainModule.ts`
12. `/home/michael/src/personal/vector/src/commands/add.command.ts`
13. `/home/michael/src/personal/vector/src/commands/module-install.command.ts`
14. `/home/michael/src/personal/vector/modules/temporal-portability-audit/index.mjs`
15. `/home/michael/src/personal/vector/modules/temporal-portability-audit/module-catalog.json`
16. `/home/michael/src/personal/vector/modules/sdlc/module-catalog.json`

If any required document is missing, unreadable, contradictory, or materially
ambiguous, stop before implementation and record the exact blocker.

## Selected-step implementation boundary

The selected atomic step owns only the first `personal` module slice:

- module ID `personal`;
- module release version `1.0.0`;
- exactly one record logical type `note`;
- one module-owned note schema definition and synchronized module catalog;
- trusted `vdbDomainModule` entrypoint;
- colocated module tests and the required generic module/runtime evidence;
- generic CLI proof through namespace creation, module installation, and
  `vector add --type note`.

The initial CLI remains the generic Vector surface. Do not add a custom
`personal note create` or `personal note capture` command.

## Strict domain boundary

The personal module owns normalized personal-knowledge notes only.

Do not add or imply an intake/ingestion domain. Do not add raw input envelopes,
source adapters, imported-file/message/transcript records, extraction candidates,
source-span records, normalization state, materialization policy, or intake-specific
fields such as `source`, `ingestionStatus`, `extractedFrom`, `confidence`, or
`classification`.

Do not add extraction, categorization, labeling, first-class tags/concepts/entities,
relationships, cross-module links, embeddings, providers, AgentWork, workflow, a
custom migration, personal-life subdomains, or a personal-specific branch under
`src/core`.

## Filesystem and Git boundaries

Production module source, schema artifacts, fixtures, and tests must remain under:

```text
/home/michael/src/personal/vector/modules/personal/
```

The canonical current-task dossier may be updated with implementation evidence.
Update the B0055 README/selected step only when required to record truthful status
or evidence; do not rewrite the preparation scope or sibling steps.

Preserve these unrelated paths and never stage or commit them:

```text
/home/michael/src/personal/vector/compose.yaml
/home/michael/src/personal/vector/.cline-iterations/
```

Do not use `git add .` or `git add -A`. Inspect status and staged/unstaged diffs,
stage explicit selected-step paths only, run `git diff --cached --check`, inspect
the complete staged diff, and commit only the selected step.

Use the exact implementation commit subject from the step:

```text
B0055-C02: Add the personal note domain module
```

## Evidence requirements

Match evidence to the claim. At minimum, implement and validate:

- valid and invalid note schema examples;
- module contribution shape: exactly one note schema and no unplanned domain slots;
- trusted module loading and catalog consistency;
- generic CLI module installation into a disposable namespace;
- generic `vector add --type note` persistence;
- retrieval/search/versioning as required by the step;
- rejected-write non-mutation;
- module/namespace/fixture teardown and absence;
- no personal-specific production branch under `src/core`;
- no intake vocabulary or behavior in the module.

Use a newly started disposable PostgreSQL fixture with explicit database arguments
for database-backed audits. Do not treat unit or provider-free evidence as proof of
fresh-process PostgreSQL persistence or teardown.

Record exact commands, results, evidence tiers, limitations, and the final commit
hash in the current-task dossier. End with separate `Changed`, `Validated`, and
`Not proven or blocked` sections. If a required criterion cannot be proven, leave
the step blocked/unproven rather than claiming completion.