# B0033 — Repair product extension schema for lifecycle provenance
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the first-class SDLC product schema after the fresh P9-06 PostgreSQL owner
exposed a contract mismatch between the migrated product schema and the existing
product-boundary lifecycle service. Preserve the closed product payload while admitting
the standard namespaced extension map required for lifecycle provenance and idempotency.

## Observed defect

After B0032 migrated the P9-06 fixture to a valid first-class product payload, the
fresh owner reached the successor write and failed with:

```text
SCHEMA_VALIDATION_FAILED
/payload must NOT have additional properties (unsupported property: extensions)
```

`ProductBoundaryLifecycleService` intentionally writes
`payload.extensions.sdlc.product-boundary-lifecycle` and its unit tests assert the
provenance/idempotency fields. The first-class product definition is closed but omits
the standard core namespaced `extensions` property. Other closed SDLC record schemas
already expose the same core extension definition. B0025-C15 explicitly lacked
PostgreSQL/P9 owner evidence, allowing this integration mismatch to escape.

## Scope

- Add `payload.extensions` to the first-class product definition using
  `vdb://schemas/core/common-types/1#/$defs/extensions`.
- Add executable positive/negative product schema coverage for a namespaced lifecycle
  extension and an invalid non-namespaced key.
- Preserve product payload closure: arbitrary top-level payload fields remain rejected.
- Rerun the P9-06 owner and record teardown/absence before reclassifying the aggregate
  failure.

## Explicit non-goals

- Do not remove lifecycle provenance/idempotency from the production service.
- Do not open the product payload broadly or permit unnamespaced extension keys.
- Do not add module-private DDL, migrations, new logical types, or live-provider scope.
- Do not change P9-09/P9-10 or the P9-76 promotion gate in this bugfix.
- Do not modify unrelated B0030 files.

## Numbered delivery plan

| Commit | Purpose | Affected files | Required evidence | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Record and repair the product schema/service extension contract. | product definition; schema/service tests; B0033/current-task dossier | focused schema/service tests; definition audit; catalog; typecheck; diff check | `B0033-C1: Admit namespaced product lifecycle extensions` |
| C2 | Validate P9-06 against the repaired product schema and classify the next failure. | B0033/B0032/current-task evidence; Phase 09 ledger if required | fresh strict P9-06 PostgreSQL owner; teardown/absence; exact invariant results | `B0033-C2: Validate product lifecycle schema integration` |

## Status

The integration defect was reproduced and C1 admitted the standard namespaced extension
map without opening the product payload. Focused schema/service, definition, catalog,
typecheck, and fresh P9-06 PostgreSQL owner evidence passed. P9-76 remains
`STOP_BLOCKED` because aggregate and explicit-live promotion prerequisites remain.
