# Release to GitHub: plan

Status on 2026-12-03: a plan. Nothing in it has been started, and nothing starts until sdlc is installed here, which waits on the sdlc installer series. The owner's instruction is to improve Vector correctly, not haphazardly. It records what must be true before this repository is published, the decisions already made, and the order of work.

This directory is working material for the release. It is removed or moved to an archive before the repository is made public (see the release checklist).

## Goal

Publish the Vector runtime on GitHub in a state a stranger, or an agent reading on a stranger's behalf, can understand in five minutes, install, and test. It is presented as what it is: an experiment in context engineering that stores an agent's working knowledge as versioned records and typed relationships.

## Decisions already made by the owner

1. **Licence:** MIT.
2. **History:** the existing commit history is kept. It is short because earlier git objects were lost.
3. **How the work is done:** sdlc is installed in this repository first, and the clean-up is then done as sdlc work items, reviewed and merged by its agents. The public history of that work is part of what the repository shows.
4. **Domain modules:** `modules/habits` and `modules/personal` are removed from this repository. Domain modules live in their own repositories and are installed into a running instance.
5. **Only the core runtime is published.** The good part of Vector is the runtime: versioned records, schemas, typed relationships, the module contract and loader, search, the work queue, the server and the CLI. `modules/sdlc` is removed from the release entirely, vocabulary included. It is kept on a branch of its own, outside the release.
6. **Work queues do not depend on repositories.** The queue tables and code currently require a repository and a branch for every queued item. That dependency is removed.
7. **The `llm` dependency** is the owner's package at `github.com/mchandschuh/llm`, which is public. It is still declared without a licence; it needs one before a stranger may use it.
8. **Janus** is a deployment that stays on the owner's machine and may not be continued. References to it are removed from what is published.
9. **Phase plans and run logs are removed outright**, not archived. They are not fully developed and do not belong in this repository.
10. **The runtime is reviewed before release**, by sdlc work items aimed at each part of it (group C below). The review decides what is kept, repaired or removed; nothing is cleaned up ahead of it.
11. **Nothing is done before the sdlc installer series is complete.**

## Release gates

The repository is not published until every one of these holds, on the exact commit to be pushed.

1. **All tests pass.** Type check, build, every unit test, every integration test, and a strict aggregate audit with no audit disabled. On 2026-11-13 the aggregate passed 159 of 179 with 20 disabled (`.docs/test-failures/B0056-01-aggregate-20261113.md`); each of those 20 is repaired, or removed together with the code it audits. An audit is never disabled to pass this gate.
2. **sdlc is installed** and the release work items were delivered through it.
3. **The work queue has no repository dependency**: no repository or branch column is required by the queue tables, and no queue code reads one.
4. **`modules/habits` and `modules/personal` are gone** from the tree, the catalog, the compose configuration and the tests, and the running instance still loads the modules it needs from outside this repository.
5. **`modules/sdlc` is not in the release**: it is absent from the default branch, the catalog, the compose configuration, the npm scripts and the tests, and it is preserved on its own branch.
6. **A stranger can install it.** A fresh clone installs with no access to anything private, and the documented steps were followed exactly, on a clean checkout, by someone or something other than their author.
7. **A `LICENSE` file is present** and `package.json` agrees with it.
8. **A root `README.md` exists** and every claim in it is supported by something in the repository.
9. **No secret and nothing private is published**: a fresh secret scan of the commit to be pushed finds nothing, and no reference to Janus or to an absolute home directory path remains.
10. **The repository is created private first**, read once more as a visitor would see it, and only then made public.

## Findings this plan rests on

A read-only assessment was made on 2026-12-03 (`assessment.md` beside this file). In short:

- No live credential was found in the tracked files or in any of the 28 commits. A made-up key in a test fixture and literal development database passwords in tests should be replaced so that scanners do not flag them.
- A clean clone type-checks, builds and passes 1,699 unit tests with no configuration. A fresh dependency install was not tried.
- There is no root README and no LICENSE file.
- The `llm` package is declared without a licence and is fetched from the owner's repository by git. Whether a stranger can install it was not determined.
- 141 tracked files contain absolute home directory paths, 767 lines in all.
- "Janus" appears in 20 files.
- `.docs/` is 622 files and 6.5 MB, mostly phase plans and run logs. With 198 phase-numbered audit scripts and no README, the first impression is of unreviewed generated output. This is the largest influence on how the repository will be judged.
- The Apache AGE graph extension is built and created but never queried. Relationships are ordinary tables.
- Nothing in the repository measures token use or whether an agent overlooks less when given graph-derived context. There is a token budget that counts words, not model tokens, and a retrieval evaluation with gold data but no recorded results.

## Order of work

Each item becomes one or more sdlc work items. Items in the same group can run in parallel. Group C comes before any repair or clean-up, so that nothing is polished that the review then removes.

### A. Prepare

1. **Install sdlc** in this repository, with gates set to this repository's own commands (it uses npm, where sdlc's defaults are yarn). Write `.docs/repository-guidelines.md`: scope, bounds (no domain modules in this repository; work queues do not depend on repositories; no direct database access from clients) and this roadmap.
2. **Record the baseline.** Run every audit individually and every test suite, and record pass, fail or blocked for each. This is the list the first gate is checked against.

### B. Remove what is already decided

3. **Move `modules/sdlc` to its own branch and remove it from the default branch**, together with the phase 9 audits and npm scripts that exercise it and the core code that exists only to serve it, where the review in group C confirms that.
4. **Remove `modules/habits` and `modules/personal`.** Move each to its own repository first, keeping the module ids so that records already stored in a running instance stay valid, and install them into the instance from there.
5. **Remove the repository dependency from the work queue.** Drop the required repository and branch columns from the queue and attempt tables and the write-scope index keyed on them, by a new migration; remove the code that reads them. `.docs/work-queues/work-queue-dispatch-refactor.md` describes the intended shape.
6. **Remove the phase plans and run logs** under `.docs/`, the phase-numbered audit scripts that audit removed code, `automation/`, and the test fixture module under `modules/`.

### C. Review the runtime

One sdlc work item per part. Each review reads the code, its tests and the documents that explain its intent, and reports: what the part does; whether its tests prove that; what is unused, duplicated or half-finished; what is wrong; and a recommendation to keep, repair or remove, with the follow-up work items that implies. A review changes no code.

7. **Records and versions:** identity, immutable versions, the one-current-version invariant, optimistic concurrency, delete and restore, lineage (stored twice today).
8. **Schemas and validation:** schema records, resolution order, and the rule that a type with no schema is accepted unvalidated. Decide whether registered schemas become required.
9. **Relationships:** definitions, endpoint and cardinality rules, the permissive core default for undeclared predicates, and the three stores (direct relationships, assertions, temporal segments with their projections and repairs). Decide which stores the runtime needs.
10. **Carry-forward on update:** the five carry policies and the transition path that exists today, and the automatic path that does not. Decide what must work before release.
11. **Modules:** the module contract, the trusted loader and installer, and upgrade compatibility. Confirm the runtime is complete with only `modules/core` present.
12. **Work queue:** claim, lease, heartbeat, completion, expiry; the separate queue mechanisms that exist (embedding, workflow, operations, projection, repair); the agent work layer built for the sdlc module. Decide what is the runtime's and what leaves with the sdlc module.
13. **Search and embeddings:** full text, vector and hybrid search, the embedding queue and worker, the single external provider, the fixed vector dimension, and the unused retrieval extras.
14. **Server, CLI and command surface:** command registration and schemas, authority classes and routing, the single-process serialisation of commands, and any remaining path by which a client reaches the database directly.
15. **Storage and operations:** migrations (replayed on every start, no tracking table), the unused AGE extension, the custom PostgreSQL image, and the instance, release and rollback scripts.

### D. Repair what the review keeps

16. **Deliver the follow-up work items from group C**, and repair and re-enable every disabled audit that covers code that stays. Most of the core failures were attributed to command authority routing through the managed HTTP server.
17. **Make a fresh clone installable:** give the `llm` package a licence and confirm it installs for someone with no access to anything private. Check that the Docker build has what a git dependency requires.

### E. Clean

18. **Replace fixture credentials** that look real with obviously synthetic values.
19. **Remove absolute home directory paths and every reference to Janus** from tracked files.
20. **Curate what remains of `.docs/` and `scripts/test/`.** What stays on the default branch is what a reader needs: decisions, the design of each part of the runtime, and the bugfix dossiers that explain why the code is as it is.
21. **Tidy what is tracked:** stop tracking working files such as `.docs/current-task/` and agent prompt files; bring the dossier status headers in line with the method.

### F. Present

22. **Add `LICENSE`** (MIT) and the matching `package.json` fields.
23. **Write the root `README.md`** from `readme-outline.md`. It says what Vector is, what state it is in and how that was verified, how it is built (with file paths), what the experiment is, what evidence exists and what does not, and how to install and test it. It calls relationships "typed relationships in PostgreSQL" unless a graph query exists by then.
24. **Document and verify the clone, install and test path**, including what needs an embedding provider key or the custom PostgreSQL image and what does not.

### G. Evidence

25. **Measure the hypothesis.** Take ten to twenty real tasks with known answers. Give an agent context assembled from the graph, and separately context from plain search. Report the model tokens used and how often a needed related record was missing from the context. Publish the method and the result, including an unfavourable one.

### H. Release

26. **Run the release checklist** (the ten gates above) on the commit to be pushed, remove or archive this directory, create the GitHub repository as private, review it as a visitor, then make it public.

## What the README may and may not claim

| Intended message | Supported today? |
|---|---|
| Vector is an experiment in context engineering using versioned records and typed relationships | Yes: the code and its tests |
| It is a knowledge graph | Only as typed relationships in relational tables; no graph query language is used |
| Graph-derived context saves tokens | No measurement exists. State it as a hypothesis until item 25 is done |
| It stops an agent overlooking related information | No measurement exists. State it as a hypothesis until item 25 is done |
| The process weaknesses seen here were addressed in the later sdlc repository | Needs a link to that repository and to evidence there |
| The repository was reviewed and cleaned up by sdlc's agents | True once items 1 to 24 are delivered that way; the commit history will show it |

## Open questions for the owner

1. The `llm` repository is public but declares no licence. Will it carry the MIT licence too?
2. Is the branch that keeps `modules/sdlc` pushed to GitHub with the rest, or kept only on the owner's machine?
3. Is item 25, the measurement, required before publication, or may it be the first work item after?

## Files in this directory

- `README.md`: this plan.
- `assessment.md`: the read-only assessment of 2026-12-03.
- `readme-outline.md`: the sections of the future root README and the evidence available for each.
