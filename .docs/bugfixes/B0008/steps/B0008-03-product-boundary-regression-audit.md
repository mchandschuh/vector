# B0008-03 — Add product-boundary regression audit

## Status

Proven in commit `a9920f7`; strict audit, manifest/matrix, predecessor audits, syntax,
and whitespace checks passed before commit and post-commit status is clean.

## Objective

Rebuild the P9-04 strict audit around the repaired feature contract and prove the
product-boundary invariants/use cases without claiming behavior outside the executed tier.

## Audit design

The dedicated owner must include stable evidence steps for:

- schema-addressable intended users, desired outcome, v1 inclusions, exclusions,
  authority, and repository disposition;
- legacy feature compatibility and exact logical/version identity;
- `contains`/`decomposes` endpoint/carry-policy compatibility;
- missing/ambiguous/contradictory boundary inputs fail closed or remain clarification-
  required rather than becoming facts;
- repo-less deterministic boundary representation does not create repository or Workflow
  targets;
- no policy defaults are applied in this step;
- no agent/queue/scoped-work side effect is claimed;
- no new logical type/DDL/module-private persistence path is silently introduced;
- static scope and explicit limitations.

Use the actual supported surface or production schema/public façade available for the
implemented behavior. Do not create a test-only command. If the implementation remains
schema-only, report the audit as static/schema evidence and leave persistence/operator
claims to the owning later step.

## Affected artifacts

- `scripts/test/phase9_p9_04_product_boundary_representation_test.js`;
- `/home/michael/src/personal/vector/package.json`;
- `/home/michael/src/personal/vector/scripts/test/audit-manifest.json`;
- Phase 09 audit matrix and relevant ledger status;
- focused module tests only if the audit exposes a regression requiring them.

## Dependencies

- B0008-02 proven schema/catalog/module evidence;
- P9-01/P9-02/P9-03 predecessor audits;
- current P9-04 blocked audit owner and matrix mapping.

## Validation

```bash
npm run audit:phase9-p9-04-boundary
npm run check:audit-manifest
npm run check:phase9-p9-04-matrix
npm run audit:phase9-p9-01-decisions
npm run audit:phase9-p9-02-reuse
npm run audit:phase9-p9-03-intention
node --check scripts/test/phase9_p9_04_product_boundary_representation_test.js
git diff --check
```

Evidence tier: strict CLI/static/schema audit, with integration/operator evidence added
only if the repaired implementation actually executes those boundaries.

## Planned commit

```text
B0008-03: Add product-boundary regression audit
```

Any prior P9-04 blocker evidence is invalidated after B0008-02; fresh post-change audit
evidence is mandatory.

## Stop conditions

Stop if the audit cannot prove the repaired schema contract, reveals relationship or
legacy compatibility failures, or would need to broaden scope into P9-05/P9-07/P9-36.