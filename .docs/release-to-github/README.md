# Release to GitHub: plan

Status on 2026-12-03: a plan. Nothing in it has been started. It records what must be true before this repository is published, the decisions already made, and the order of work.

This directory is working material for the release. It is removed or moved to an archive before the repository is made public (see the release checklist).

## Goal

Publish Vector on GitHub in a state a stranger, or an agent reading on a stranger's behalf, can understand in five minutes, install, and test. It is presented as what it is: an experiment in context engineering that stores an agent's working knowledge as versioned records and typed relationships.

## Decisions already made by the owner

1. **Licence:** MIT.
2. **History:** the existing commit history is kept. It is short because earlier git objects were lost.
3. **How the work is done:** sdlc is installed in this repository first, and the clean-up is then done as sdlc work items, reviewed and merged by its agents. The public history of that work is part of what the repository shows.
4. **Domain modules:** `modules/habits` and `modules/personal` are removed from this repository. Domain modules live in their own repositories and are installed into a running instance.
5. **The sdlc module:** only its vocabulary is published: the record schemas and relationship definitions under `modules/sdlc/schemas`, its catalog and `vocabulary.md`. The automation built on it (commands, services, agent work definitions, workflow providers, and their tests) does not need to work, and is not published.
6. **Work queues do not depend on repositories.** The queue tables and code currently require a repository and a branch for every queued item. That dependency is removed.
7. **The `llm` dependency** is the owner's package at `github.com/mchandschuh/llm`.
8. **Janus** is a deployment that stays on the owner's machine and may not be continued. References to it are removed from what is published.

## Release gates

The repository is not published until every one of these holds, on the exact commit to be pushed.

1. **All tests pass.** Type check, build, every unit test, every integration test, and a strict aggregate audit with no audit disabled. On 2026-11-13 the aggregate passed 159 of 179 with 20 disabled (`.docs/test-failures/B0056-01-aggregate-20261113.md`); each of those 20 is repaired, or removed together with the code it audits. An audit is never disabled to pass this gate.
2. **sdlc is installed** and the release work items were delivered through it.
3. **The work queue has no repository dependency**: no repository or branch column is required by the queue tables, and no queue code reads one.
4. **`modules/habits` and `modules/personal` are gone** from the tree, the catalog, the compose configuration and the tests, and the running instance still loads the modules it needs from outside this repository.
5. **`modules/sdlc` holds vocabulary only**, installs cleanly as a module, and its schemas validate their own examples.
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

Each item becomes one or more sdlc work items. Items in the same group can run in parallel.

### A. Prepare

1. **Install sdlc** in this repository, with gates set to this repository's own commands (it uses npm, where sdlc's defaults are yarn). Write `.docs/repository-guidelines.md`: scope, bounds (no domain modules in this repository; work queues do not depend on repositories; no direct database access from clients) and this roadmap.
2. **Record the baseline.** Run every audit individually and every test suite, and record pass, fail or blocked for each. This is the list the first gate is checked against.

### B. Remove

3. **Reduce `modules/sdlc` to its vocabulary.** Keep the catalog, the schema and relationship definitions and `vocabulary.md`. Remove its commands, services, agent work definitions, workflow providers and the tests of those, and the phase 9 audits and npm scripts that exercise them. Keep or write tests that the vocabulary installs and that each schema accepts its examples and rejects its negative examples.
4. **Remove `modules/habits` and `modules/personal`.** Move each to its own repository first, keeping the module ids so that records already stored in a running instance stay valid, and install them into the instance from there.
5. **Remove the repository dependency from the work queue.** Drop the required repository and branch columns from the queue and attempt tables and the write-scope index keyed on them, by a new migration; remove the code that reads them. `.docs/work-queues/work-queue-dispatch-refactor.md` describes the intended shape.
6. **Remove what is dead:** the unused AGE extension (or add one real query that uses it and say so), the search provider nothing references, and the test fixture module under `modules/`.

### C. Repair

7. **Repair and re-enable every remaining disabled audit.** Most of the core failures were attributed to command authority routing through the managed HTTP server. Any remaining path by which a client reaches the database directly is removed at the same time.
8. **Make a fresh clone installable:** give the `llm` package a licence and confirm it installs for someone with no access to anything private, or replace the dependency with the small provider interface this repository needs. Check that the Docker build has what a git dependency requires.

### D. Clean

9. **Replace fixture credentials** that look real with obviously synthetic values.
10. **Remove absolute home directory paths and every reference to Janus** from tracked files.
11. **Curate `.docs/`, `scripts/test/` and `automation/`:** decide for each part whether it is kept, kept in an `archive` branch, or removed. What remains on the default branch should be what a reader needs: decisions, the design of each subsystem, and the bugfix dossiers that explain why the code is as it is.
12. **Tidy what is tracked:** stop tracking working files such as `.docs/current-task/` and agent prompt files; bring the dossier status headers in line with the method.

### E. Present

13. **Add `LICENSE`** (MIT) and the matching `package.json` fields.
14. **Write the root `README.md`** from `readme-outline.md`. It says what Vector is, what state it is in and how that was verified, how it is built (with file paths), what the experiment is, what evidence exists and what does not, and how to install and test it. It calls relationships "typed relationships in PostgreSQL" unless a graph query exists by then.
15. **Document and verify the clone, install and test path**, including what needs an embedding provider key or the custom PostgreSQL image and what does not.

### F. Evidence (may follow publication)

16. **Measure the hypothesis.** Take ten to twenty real tasks with known answers. Give an agent context assembled from the graph, and separately context from plain search. Report the model tokens used and how often a needed related record was missing from the context. Publish the method and the result, including an unfavourable one.

### G. Release

17. **Run the release checklist** (the ten gates above) on the commit to be pushed, remove or archive this directory, create the GitHub repository as private, review it as a visitor, then make it public.

## What the README may and may not claim

| Intended message | Supported today? |
|---|---|
| Vector is an experiment in context engineering using versioned records and typed relationships | Yes: the code and its tests |
| It is a knowledge graph | Only as typed relationships in relational tables; no graph query language is used |
| Graph-derived context saves tokens | No measurement exists. State it as a hypothesis until item 16 is done |
| It stops an agent overlooking related information | No measurement exists. State it as a hypothesis until item 16 is done |
| The process weaknesses seen here were addressed in the later sdlc repository | Needs a link to that repository and to evidence there |
| The repository was cleaned up by sdlc's agents | True once items 1 to 15 are delivered that way; the commit history will show it |

## Open questions for the owner

1. Is `github.com/mchandschuh/llm` public, and will it carry the MIT licence too?
2. For item 11, is an `archive` branch acceptable for the phase plans and run logs, or should they be removed outright?
3. May the owner's GitHub handle remain in schema addresses and dependency references? (Assumed yes, since the repository is published under that account.)
4. Should item 16 be done before publication, or as the first public work item afterwards?

## Files in this directory

- `README.md`: this plan.
- `assessment.md`: the read-only assessment of 2026-12-03.
- `readme-outline.md`: the sections of the future root README and the evidence available for each.
