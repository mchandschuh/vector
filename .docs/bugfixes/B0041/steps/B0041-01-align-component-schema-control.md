# B0041-01 — Align P9-63 component schema control

## Contract

P9-63 must prove the first-class component schema is available for the module while its
owner-specific nested allocation path does not persist a `component` logical record.

## Required validation

```bash
node --check scripts/test/phase9_p9_63_nested_component_responsibility_dependency_allocation_test.js
npm run typecheck -- --pretty false
git diff --check
```

Run the strict owner on fresh PostgreSQL and verify teardown/absence.