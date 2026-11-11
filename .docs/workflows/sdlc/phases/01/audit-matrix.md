# Phase 1 Audit Matrix

This is the normative rule contract for relationship governance, module loading, and
`vector sdlc audit`. It distinguishes the intended Phase 1 runtime from the existing
artifact-only checks so the design does not overclaim implemented enforcement.

## Finding and command-result contract

Every rule emits a stable ID, never an identifier inferred from a human message.

```ts
interface AuditFinding {
  ruleId: string;
  owner: 'core' | `module:${string}`;
  severity: 'error' | 'warning' | 'info';
  disposition: 'block' | 'audit';
  timing: 'startup' | 'install' | 'preflight' | 'proposed-state' | 'migration' | 'audit' | 'lifecycle-gate';
  code: string;
  message: string;
  affectedRefs: QualifiedRecordRef[];
  definition?: {
    logicalId: string;
    recordId: string;
    source: 'exact' | 'namespace-default' | 'core-default';
    origin: 'protected-core-bootstrap' | 'namespace-installed' | 'core-bootstrap';
  };
  details?: Record<string, unknown>;
}
```

- A **blocking** `error` aborts the mutation. It maps to the standard failure envelope
  with `error.code: "VALIDATION_FAILED"`, except module availability/integrity failures,
  which use `MODULE_UNAVAILABLE`. `details` contains the complete finding(s), resolved
  definition provenance where applicable, and qualified endpoint references.
- An **audit** finding is returned by `sdlc audit` in its standard success envelope.
  `--strict` exits non-zero when the report contains audit `error` findings. Warnings and
  info findings remain visible without blocking ordinary drafting.
- Checks marked **planned** define required behavior and tests; they do not claim that
  the current codebase enforces them. **Artifact-only** checks prove static catalogs or
  pre-runtime SDLC policy interpretation. **Implemented** means production command or
  storage behavior is covered by its listed executable test.

## Matrix

| Stable rule ID | Owner | Inputs / query basis | Severity; disposition; timing | Error/result shape | Evidence and current status |
|---|---|---|---|---|---|
| `core.module.availability` | core | Active `installed_modules` in affected namespaces; required module ownership of requested record/predicate; loaded `ModuleRegistry` | error; block; startup, preflight, audit | `MODULE_UNAVAILABLE`; includes module ID/version, namespace, source, repair hint | Partial executable envelope proof: `npm run audit:module-runtime` N1 proves an unloaded install request. Persisted startup/governed-operation coverage remains planned. |
| `core.module.integrity` | core | Trusted root/package resolver, API version, module ID/version, entrypoint, declared integrity; registry identity dedupe key | error; block; startup, install | `MODULE_UNAVAILABLE` at startup, `VALIDATION_FAILED` at explicit install; details identify mismatch/conflicting source | Planned: trusted-root, API mismatch, integrity mismatch, dedupe/conflict tests |
| `core.module.conflict` | core | Active `installed_modules` grouped by module ID and complete canonical runtime identity | error; block; startup, install, preflight, audit | `MODULE_CONFLICT`; namespace/logical-installation sorted identities, field-level diff, repair guidance | Implemented startup proof: `npm run audit:module-runtime` C1/N4/T2 reverse-inserts divergent versions in two namespaces, proves the fresh CLI JSON envelope/no-import/no-routing behavior and cleanup. Aligned upgrade/rollback remains planned. |
| `core.definition.resolution` | core | `active_relationship_definitions`: exact `(namespace,predicate)`, then namespace default, then protected core default in `default` | error; block; preflight, audit | `VALIDATION_FAILED` only if a required active definition is unavailable/invalid; otherwise result records selected source/origin | Implemented: `npm run test:relationship-governance` B5 proves the core-default resolution/provenance surface; resolver unit/integration coverage proves precedence and fail-closed invalid projections. |
| `core.definition.provenance` | core | Resolved definition logical/current record IDs, module/version, source/origin; candidate direct relationship provenance columns | error; block; proposed-state | `VALIDATION_FAILED` with `definitionLogicalId`, `definitionRecordId`, `definitionSource`, `definitionOrigin`, endpoint refs | Implemented: `npm run test:relationship-governance` B5 proves the CLI receipt’s definition/module and exact endpoint-version provenance. |
| `core.endpoint.legacy-uncertain` | core | Migrated `relationships.endpoint_resolution = unresolved-legacy`; absent endpoint-version proof | warning; audit; migration, audit | `LEGACY_ENDPOINT_UNRESOLVED`; affected relationship/version refs; never synthesizes a current endpoint | Partial executable service proof: `RelationshipLintService` emits the warning from durable projection data without endpoint rewriting. B23 owns executable audit routing; dedicated migrated-row operator fixture remains planned. |
| `core.relationship.endpoint` | core | Resolved current endpoint records/types; resolved policy `source/target.allowedLogicalTypes` when present | error; block; preflight, proposed-state | `VALIDATION_FAILED`, finding code `RELATIONSHIP_ENDPOINT_INVALID`, policy provenance and actual/allowed types | Planned validator and rollback integration tests; artifact-only `sdlc_rejects_bad_endpoint_and_invalid_enabled_document` scenario |
| `core.relationship.category` | core | Requested/normalized category and declared policy category | error; block; preflight | `VALIDATION_FAILED`, code `RELATIONSHIP_CATEGORY_INVALID`, requested/allowed category and policy provenance | Planned core contract-validator unit test |
| `core.lineage.revision-of` | core | Protected `revisionOf` policy; system actor; source/target version IDs, namespace/logical-record identity, immediate predecessor, existing lineage edge | error; block; proposed-state, migration, audit | `LINEAGE_INTEGRITY_INVALID`; includes raw/canonical predicate, lineage resolution, endpoint/version evidence, and protected-policy provenance | Planned lifecycle/migration/query tests; public/module/import lineage mutation is rejected before persistence |
| `core.relationship.semantic-family` | core | Definition `semanticFamily` identifier and immutable definition provenance; legacy classification resolution | error at definition registration for invalid identifier; otherwise info/audit; install, migration, audit | `INVALID_SEMANTIC_FAMILY` for malformed definition input; legacy output uses `semanticFamily: null`, `classificationResolution: unresolved-legacy` | Planned generic identifier/provenance and non-inference tests; core never enumerates or authorizes by module family |
| `core.relationship.cardinality` | core | Transaction-visible candidate edge plus `listRelationships` count constrained by predicate/policy side | error; block; proposed-state | `VALIDATION_FAILED`, code `RELATIONSHIP_CARDINALITY_EXCEEDED`, limit/count/affected refs | Planned concurrent transaction and rollback integration tests |
| `core.relationship.cycle` | core | Transaction-visible reachability query for candidate edge and same acyclic predicate/policy | error; block; proposed-state | `VALIDATION_FAILED`, code `RELATIONSHIP_CYCLE`, witness path and policy provenance | Planned runtime validator/integration tests; artifact-only `sdlc_reject_decomposition_cycle` scenario |
| `core.relationship.duplicate` | core | Candidate identity lookup plus database uniqueness constraint; legacy identity semantics remain authoritative | error; block; proposed-state | `VALIDATION_FAILED`, code `RELATIONSHIP_DUPLICATE`; maps DB conflict without leaking driver details | Planned storage/command rejection and rollback tests |
| `core.predicate.unregistered` | core | Predicate has no exact registered definition; resolver selected namespace/core default | info; audit; preflight, audit | `UNREGISTERED_PREDICATE`; result includes fallback definition/source; never rejects merely because it is unregistered | Partial executable service proof: `RelationshipLintService` reports unregistered durable predicates read-only. B23 owns CLI/audit routing. |
| `core.relationship.generic-lint` | core | Direct edge resolved through a permissive default; optional module/domain lint identifies a likely governed semantic link | warning; audit; audit | `GENERIC_RELATIONSHIP_LINT`; edge refs, fallback provenance, suggested registered predicate(s) where available | Partial executable service proof: suggestions contain every active exact policy compatible with current endpoint types; the lint never chooses or persists a semantic link. B23 owns audit routing. |
| `core.relationship.required` | core or `module:<id>` | Required-relationship rule, candidate/current record, transaction-visible direct edges/assertions, optional lifecycle state | warning; audit; proposed-state, audit; error/block only at named lifecycle-gate | `REQUIRED_RELATIONSHIP_MISSING`; rule owner, target record, expected predicate/endpoint, lifecycle gate if any | Partial executable warning-service proof for active `warning` rules; B23 owns lifecycle/audit facade wiring. |

## Cross-namespace boundary

`crossNamespace: allow | deny | inherit` is a definition-policy input. This matrix
requires resolution evidence to be preserved in a future relationship assertion; it
does **not** invent Phase 1 authorization enforcement. The existing pre-runtime scenario
suite exercises all three policy options and labels that evidence artifact-only.

## Coverage discipline

1. New rules require a matrix row before implementation.
2. Every implementation PR must change the row status and link a focused test.
3. A test name/audit invariant uses the stable rule ID (or a documented `sdlc_*`
   scenario ID) so reports can be aggregated across CLI, service, and integration layers.
4. Any `block` rule needs a rollback/non-persistence proof; any `audit` rule needs report
   and strict-mode behavior coverage.
5. `npm run check:audit-matrix-coverage` parses these rows and the checked-in audit
   manifest. It fails when an **Implemented** rule lacks an executable audit owner or
   an audit references an unknown matrix rule. Partial, planned, and artifact-only rows
   are printed as intentionally incomplete rather than counted as implemented proof.
