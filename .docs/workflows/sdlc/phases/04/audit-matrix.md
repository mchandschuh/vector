# Phase 04 Audit Matrix

This matrix documents the cross-namespace, federated-traversal, and
repository-alias audit invariants introduced by Phase 04 (P4-04, P4-07,
P4-10). It is **additive**: every row reports against behavior that is
already enforced by the proven P4-04 / P4-07 / P4-10 runtime code paths.
P4-11 does not modify any prior Phase 02 or Phase 03 guarantees.

## Rule-record contract

Every row uses the canonical envelope from
[`../02/audit-matrix.md`](../02/audit-matrix.md#rule-record-contract):
`ruleId` / `reasonCode`, `owner` / `timing` / `severity`,
`exactRefs` / `queryBasis`, `proof`, `recovery`. A row is `Implemented`
only when its `audit-manifest.json` mapping names an executable audit
owner with fixtures and audit-step ID; `Planned` rows are documented but
have no executable owner in this step because their runtime invariants
are enforced by the already-proven core code paths and no persisted
record source is available to a record-driven audit provider.

## Implemented SDLC provider and operator-proof ledger

The registered `modules/sdlc` provider `ProxyMergeAttributionAuditProvider`
implements `sdlc.proxy.merge-attribution`; the existing
`RepositoryAliasAuditProvider` (its placeholder rule ID re-keyed to
`phases/04/audit-matrix.md` row `sdlc.collision.alias-candidate`)
implements `sdlc.collision.alias-candidate`. Both are wired into
`audit.sdlc-phase-four` in `scripts/test/audit-manifest.json`. The
fresh-process operator proof in `scripts/test/sdlc_phase_four_test.js`
proves both providers' positive-finding paths under `--strict`. The
two Planned rows document invariants already proven by P4-04 / P4-07.

| Rule ID | Owner | Timing | Severity | Query / required outcome | Status / required evidence |
| --- | --- | --- | --- | --- | --- |
| `sdlc.cross-namespace.policy-rejection` | `module:sdlc` | `audit` | `error` | A cross-namespace relationship-assertion write that P4-04's `CrossNamespaceAssertionCoordinator.create` rejects with reasonCode `CROSS_NAMESPACE_POLICY_DENIED`, `DEFINITION_DENIES_CROSS_NAMESPACE`, or `SAME_NAMESPACE_PAIR`. The coordinator throws `CrossNamespaceAssertionRejectedError` and the entire transaction rolls back — no record is persisted, so a record-driven audit provider cannot enumerate rejections. Recovery = correct the pair per `CrossNamespaceAuthorizationPolicy.canCreate` and rerun the dry-run. Cross-references: `phases/04/validation.md` `XNS-CORE-02`, `phases/04/decisions.md#P4-D2`, `phases/04/decisions.md#P4-D3`. | Planned — runtime invariant enforced by `src/core/assertions/CrossNamespaceAssertionCoordinator.ts`; proven by P4-04's read-after-rejection integration tests (`tests/integration/crossNamespaceAssertion.integration.test.ts`). Promotes to the implemented tier when a rejection receipt record is persisted. |
| `sdlc.collision.alias-candidate` | `module:sdlc` | `audit` | `warning` | A `repository-alias` record with `payload.reconciliationStatus === 'unreviewed'` whose normalized `(provider, aliasUrl)` identity key matches a `component` / `external-dependency` / `repository` record in the alias's `canonicalCandidate.namespace`. Affected refs name `[alias, canonicalCandidate]`; reasonCode `ALIAS_COLLISION_DETECTED`; recovery = run `sdlc alias merge --alias <ns:logicalId> --into <ns:logicalId> --actor <id> --reason <text>`. Cross-references: `phases/04/validation.md` "Repository alias / proxy detection and explicit merge rules (P4-10)", `phases/04/decisions.md#P4-D6`, `modules/sdlc/src/RepositoryAliasAuditProvider.mjs`. | Implemented — owner `audit.sdlc-phase-four` (manifest entry; unit-test positive-finding path proven by `modules/sdlc/tests/unit/RepositoryAliasAuditProvider.test.ts` and the P4-10 integration test `modules/sdlc/tests/integration/repositoryAliasCollisionAndMerge.integration.test.ts`). |
| `sdlc.proxy.merge-attribution` | `module:sdlc` | `audit` | `error` | A `repository-alias` record with `payload.reconciliationStatus === 'confirmed-duplicate'` whose `metadata.audit.mergedInto` lacks any of the four P4-D6 attribution fields: `actor`, `beforeIdentity`, `afterIdentity`, `mergedAt` — i.e. an un-attributed silent merge that P4-D6 forbids. Affected refs name the alias; reasonCode `PROXY_MERGE_NOT_ATTRIBUTED`; recovery = re-merge via `sdlc alias merge` with explicit `--actor` and `--reason`. Cross-references: `phases/04/validation.md` "Repository alias / proxy detection and explicit merge rules (P4-10)", `phases/04/decisions.md#P4-D6`, `modules/sdlc/src/RepositoryAliasMergeMutationPlanBuilder.mjs`. | Implemented — owner `audit.sdlc-phase-four` (manifest entry; unit-test positive-finding path proven by `modules/sdlc/tests/unit/ProxyMergeAttributionAuditProvider.test.ts`). |
| `sdlc.disclosure.leakage` | `module:sdlc` | `audit` | `error` | A federated-traversal receipt node whose `status` is `denied` or `unavailable` and that carries any content field beyond `{ref, status, reasonCode?}` — i.e. a `logicalType`, `title`, or payload field. P4-07's `FederatedTraversalNode` TypeScript interface (line 56-64 of `src/core/traversal/FederatedTraversalService.ts`) forbids this at the type level: a `denied`/`unavailable` node physically cannot carry `logicalType` or other content. The runtime invariant is therefore enforced by the type contract, not by a record-driven audit provider; no `federated-traversal-receipt` records are persisted (the `FederatedTraversalResult` is in-memory only). Cross-references: `phases/04/validation.md` "Federated traversal disclosure rules (P4-07)", `phases/04/data-flows.md` lines 84-145, `phases/04/decisions.md#P4-D5`, `src/core/traversal/FederatedTraversalService.ts`. | Planned — runtime invariant enforced by `FederatedTraversalNode`'s type contract; proven by P4-07's unit test `tests/unit/traversal/FederatedTraversalService.test.ts` (5 tests) and integration test `tests/integration/federatedTraversal.integration.test.ts` (real PostgreSQL). Promotes to the implemented tier when receipt records are persisted. |

## Manifest and operator-proof traceability

The two Implemented rows above (`sdlc.collision.alias-candidate`,
`sdlc.proxy.merge-attribution`) are mapped to `audit.sdlc-phase-four` in
`scripts/test/audit-manifest.json` with `matrixRuleIds: [...]` listing
exactly those two IDs (Planned rows do not require a manifest owner per
The fresh-process
operator proof in `scripts/test/sdlc_phase_four_test.js` (invoked via
`node scripts/test/sdlc_phase_four_test.js --strict` and indirectly via
`npm run check:audit-manifest` plus a four-rule-scoped
`scripts/check_audit_matrix_coverage.js` invocation),
which spawns the coverage checker, the manifest validator, and the two
provider unit tests, asserting each provider emits under an exact
representative fixture.

P4-11 introduces no new `core.*` rules and no edits under `src/core/`.
Generic audit orchestration (`AuditService`) remains unchanged; the new
operators are SDLC-owned audit provider rows per the step file's
non-negotiable boundary.
