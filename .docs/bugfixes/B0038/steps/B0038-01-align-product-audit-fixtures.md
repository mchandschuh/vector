# B0038-01 — Align Phase 09 product audit fixtures

## Contract

Every Phase 09 owner that persists a product must use the first-class `product` logical
type, a `product.*` identity where applicable, and the closed payload contract requiring
`kind`, `status`, and `productBoundary`. A feature record remains valid only when it is
an independent feature/scope record rather than a product substitute.

## Reproduction

Fresh provider-free aggregate:

```text
run: audit-log-all-1790805446-3694435
total: 173
passed: 154
failed: 17
blocked: 2
exit: 1
teardown: verified container_absent=true data_absent=true evidence_absent=true
```

Representative direct failures were `SchemaValidationError` for missing product
`kind`/`productBoundary`, `AtomicCriterionRequirementMutationError` for a feature product,
and `ArchitectureDecisionFinalizationError: product ref must identify product`.

## Required implementation

- Update only owner fixture identity/type/payload data.
- Keep exact current-version references synchronized with the migrated identity.
- Use a valid `external-reference.reference` object in P9-23 rollback setup.
- Preserve each owner’s assertions and teardown/absence proof.

## Required validation

```bash
node --check <each changed owner>
npm run typecheck -- --pretty false
git diff --check
```

Run each changed owner with the repository’s explicit disposable PostgreSQL arguments;
record safe totals, invariant results, exit status, and teardown/absence only.

## Status

Implementation is complete and bounded to audit fixtures. Syntax checks and `git diff
--check` passed. Fresh focused PostgreSQL validation passed all eleven changed owners
across B0038-C1 and B0039-C2. B0039-C2 run
`b0039-c2-focused-1790870560-4060505` passed `prepare:test-db` and independently proved
`container_absent=true data_absent=true`.