---
name: domain-module-development
description: Use when adding, moving, testing, or reviewing a Vector domain module. Enforces a domain-neutral core and colocated module test convention.
---

# Vector Domain Module Development

## Non-negotiable boundary

`src/core/` supplies reusable platform mechanics only: trusted loading, manifests,
installation, generic schema and relationship-policy mechanics, command registration,
transaction-aware validation, audit orchestration, and error/result envelopes.

A module owns its domain vocabulary, schemas, policies, validators, commands, fixtures,
and tests. Adding a conforming module must not require a module-ID/type/predicate branch
or other module-specific production change in `src/core/`.

## Required module layout

```text
vector-module-<moduleId>/        (its own repository)
  module-catalog.json
  src/                         # module runtime/commands/validators
  schemas/                     # module-owned definition artifacts
  tests/
    unit/                      # pure module policy, validator, and command tests
    integration/               # optional module+core/storage integration tests
    fixtures/                  # module-owned test data
    audit/                     # optional module-specific audit helpers
```

Every domain module is its own repository named `vector-module-<moduleId>`,
checked out beside the Vector checkout. The core module is part of Vector and stays in
this repository at `modules/core`; use it only for protected core bootstrap definitions
and resources. Do not
place domain types in `src/core/schemas/defaultSchemas.ts`.

## Test placement and discovery

- Core platform tests belong in `tests/unit/` or `tests/integration/`.
- Domain behavior tests belong in the module's own repository, `vector-module-<moduleId>/tests/`,
  and run there with `npm test`; they import the runtime as `vector/src/...` from the
  Vector checkout named by `VECTOR_ROOT` (default `../vector`).
  `npm test` runs all discovered tests; `npm run test:modules` runs only colocated
  module tests.
- A module test imports its own files and public core contracts/services. Do not rely
  on unexported core internals just to test a domain module.
- Keep module fixtures inside that module unless they intentionally prove generic core
  portability.

## Audit responsibilities

`scripts/test/` contains repository/operator-facing strict audits that exercise the
actual CLI and may coordinate several modules. Do not execute arbitrary tests from an
installed module merely because it is installed: that would be a new trusted-code
execution surface.

Database-backed audits must run against a newly started disposable repository PostgreSQL
container. Run `npm run prepare:test-db -- <explicit database CLI arguments>` before the
audit script and pass the same explicit arguments to the script; do not select the audit
database through `VDB_DB_*`, `VDB_POSTGRES_*`, or `.vdbrc`/`.vdbrc.json` configuration.

Until a trusted manifest has a reviewed audit-entrypoint contract, root audit scripts
explicitly invoke checked-in reference-module audits. When such a contract is added,
discovery must be deterministic, manifest-declared, trusted-source verified, and
separate from ordinary Vitest discovery.

## Required portability proof

When implementing the generic module runtime, add a synthetic non-SDLC module fixture
that contributes a schema, relationship policy, validator, command, and audit provider.
Prove it installs and runs without any module-specific production edit under `src/core/`.

## Agent checklist

1. Create or update the module manifest, schema/policy artifacts, and catalog.
2. Put module source and tests in the `vector-module-<moduleId>` repository.
3. Keep core changes generic; reject a proposed core switch on the module ID.
4. Run `npm run test:modules`, affected strict module audits, and `npm test` as scope
   requires.
5. Add/maintain a portability test when changing module platform contracts.
