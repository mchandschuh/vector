# Current Audit Remediation Todo

Source: **v1 Alpha Vector CLI Audit Review** (2026-07-26). This checklist is scoped to audit findings and is maintained as work is validated.

## Release Distribution

- [ ] **A1 / P0-1:** Audit `npm pack` installed into a clean temporary project, invoke the packaged `vector` executable, and prove no source-tree/dev-dependency reliance. Document supported Node/OS matrix.

## Diagnostics and Database Operational Readiness

- [ ] **A2 / P0-2:** Make required `doctor` failures exit nonzero while preserving JSON diagnosis; add `--report-only` for intentional zero-exit reporting.
- [ ] **A3 / P0-3:** Expand `doctor` to migration-ledger/schema-object/index/constraint checks and embedding connectivity/dimension verification with configured/reachable/operational/degraded statuses.
- [ ] **A4 / P1-11:** Replace public raw PostgreSQL duplicate-schema constraint messages with a stable storage-independent error contract.

## Extension and Automation Contracts

- [ ] **A5 / P0-4:** Define trusted-local-extension model and harden custom-module discovery/error handling, deterministic ordering, and sensitive-error redaction.
- [ ] **A6 / P0-5:** Define command-file prevalidation/stop-on-failure/partial-commit/dry-run/restartability contract and prove all error/state paths. B0026 owns the installed SDLC `sdlc add` dry-run regression; broader command-file atomicity remains open.
- [x] **A7 / P1-9:** Make command-file support universal at runner level and publish normalized schemas for every built-in command.
- [ ] **A8 / P1-8:** Correct the search introspection example to `--hybrid`; execute every published command example through automated audit validation.

## Persistence and Lifecycle Evidence

- [ ] **A9 / P0-6:** Add fresh bootstrap, repeat-init, upgrade snapshot, interrupted migration, concurrent init, and downgrade/incompatibility evidence.
- [ ] **A10 / P0-7:** Prove force deletion physically cascades namespace-owned rows/graph artifacts/embedding work and is race/rollback safe.
- [ ] **A11 / P1-10:** Strengthen lineage audit with seven-version graph cardinality, root/current/predecessor/cycle/depth/active-only/rollback invariants.
- [ ] **A12 / P1-12:** Define and prove payload-only `log_entry` embedding lifecycle and semantic/hybrid search behavior.

## Working Notes

- 2026-07-26 — Checklist recreated after environment cleanup removed the initial working file.
- 2026-07-26 — **A7 completed.** `InMemoryCommandRegistry` normalizes every built-in command with `supportsCommandFile: true`, an inline JSON Schema describing `parse()` output, and built-in provenance. `runCommandFiles()` no longer makes command-specific capability decisions. Custom modules are also universally command-file-capable but must declare their own schema because their normalized input is external.
- 2026-07-26 — Corrected search’s published hybrid example. Strict unit tests plus `test:advanced-features` prove a built-in command executes through the shared runner, and every introspected module reports command-file support plus a schema.