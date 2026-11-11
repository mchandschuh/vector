# B0008-04 — Revalidate and close P9-04

## Status

Proven in the final B0008-05 closure commit. B0009 resolved the prior Workflow typecheck
blocker, B0008-COR1 resolved the reproduced design-brief schema-test harness failure, and
the final fresh fixture-backed module/P9 regression set passed with verified teardown.

## Objective

Revalidate P9-04 after the schema and audit repair, synchronize Phase 09 status truthfully,
and decide whether the sequential chain may continue to P9-05.

## Implementation/design boundary

- Update P9-D01 and the runtime-reuse registry only to reflect evidence-backed compatible
  feature evolution; do not claim a new type or broader semantics without explicit proof.
- Update P9-04 ledger/matrix/current-task dossier with exact B0008 commit and audit evidence.
- Rerun all predecessor and affected schema/module checks after the final relevant change.
- Keep P9-04’s non-goals intact: no defaults, architecture, repository work, or intake
  canonicalization.
- Continue to P9-05 only if every P9-04 blocking/required row is proven and no owner-
  reserved decision remains unresolved. Otherwise record `STOP_BLOCKED`.

## Affected artifacts

- Phase 09 `decisions.md`, `decision-adoption.json`, `runtime-reuse-registry.json`,
  `todo.md`, and `audit-matrix.md`;
- B0008 README/steps and final B0008 current-task dossier;
- P9-04 evidence/status record.

## Dependencies

- B0008-01/C1, B0008-02/C2, and B0008-03/C3 proven;
- fresh schema/catalog/module/audit evidence;
- P9-01/P9-02/P9-03 predecessor evidence.

## Validation

```bash
npm run audit:phase9-p9-01-decisions
npm run audit:phase9-p9-02-reuse
npm run audit:phase9-p9-03-intention
npm run audit:phase9-p9-04-boundary
npm run audit:definitions
npm run check:module-catalog
npm run test:modules
npm run typecheck
npm run lint
npm run check:audit-manifest
npm run check:phase9-p9-01-matrix
npm run check:phase9-p9-02-matrix
npm run check:phase9-p9-03-matrix
npm run check:phase9-p9-04-matrix
git diff --check
```

Evidence tier: documentation review plus static/schema/module regression and strict
operator audit. Add fresh PostgreSQL/persistence evidence only if C2/C3 introduce runtime
behavior that requires it; never substitute static proof for that higher tier.

## Planned commit

```text
B0008-04: Revalidate and close P9-04
```

The commit is `proven` only after the final staged diff, commit hash, and post-commit
verification are recorded. B0008 README status may become `COMPLETED_EVIDENCE_DOCUMENTED`
only when every required B8/P9-04 criterion is proven.

## Stop/continue gate

- `CONTINUE` to P9-05 only after P9-04-I1/I2 and all required rows are proven.
- `STOP_BLOCKED` if schema compatibility, legacy feature usage, relationship compatibility,
  or required evidence remains unresolved.
- Do not silently defer the schema contract merely to advance the Phase 9 chain.

`CONTINUE` to the exact P9-05 successor is now evidence-eligible: P9-04 invariants,
predecessor audits, module regressions, Workflow/typecheck checks, and final fixture
teardown all passed. This closure does not itself open or implement P9-05; that successor
remains planned until separately executed under its own fresh dossier and evidence gate.
Owners must resolve or explicitly reclassify those failures before P9-04 can be marked
`proven` and P9-05 can open.