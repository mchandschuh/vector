# Phase 1 Validation Model

## Validation sequence

The [audit matrix](./audit-matrix.md) is authoritative for stable rule IDs, ownership, severity, blocking vs audit disposition, timing, result shape, and required evidence. This document defines how those rules compose in the mutation flow.

1. **Preflight:** parse command input, validate command schema, resolve namespace,
   load required module(s), resolve endpoint records and their logical types/current
   versions.
2. **Write candidate state:** insert/update the candidate record, direct edge, policy
   record, and required projections in one storage transaction.
3. **Validate proposed state:** resolve the relationship definition, execute core
   contract checks, then relevant loaded module validators using the same transaction.
4. **Decide:** any `error` becomes `DomainValidationError` and rolls back; warnings
   are returned with the successful mutation and surfaced by `sdlc audit`.

## Definition resolution and default behavior

Resolution is exact active definition for `(namespace, predicate)`, then namespace
default, then core default. A resolved policy reports its source and definition record
identity in command results.

Each control is independent and opt-in. The resolved policy result always includes
`definitionLogicalId`, `definitionRecordId`, `definitionSource`,
`definitionOrigin`, `definitionNamespace`, and `moduleId`. The protected core
fallback has `definitionSource: core-default` and
`definitionOrigin: protected-core-bootstrap`; see
[default-policy ownership](./relationship-catalog.md#core-default-policy-ownership).

| Definition field | When omitted |
|---|---|
| source/target allow-list | any logical type is permitted |
| category | command category remains accepted |
| semantic family | no domain classification is implied or inferred |
| cardinality | no cardinality check |
| acyclic | no cycle check |
| required | no required-link rule |
| storage mode | direct Phase 1 storage is accepted |
| carry policy | unmanaged; no automatic inheritance |

The core default is the compatibility rule for `related`/`relatedTo` and other
unregistered predicates.

## Blocking core checks

- active required module is unavailable or integrity/API validation fails;
- a declared source/target type is incompatible;
- declared category conflicts with the request;
- declared cardinality is exceeded;
- a predicate marked acyclic would create a cycle;
- a declared asserted/materialized-only predicate is authored through the wrong
  Phase 1 storage path;
- duplicate relationship identity violates the existing database invariant.

`semanticFamily` is not a second category and is not a client-selectable authorization
override. The core compares only the requested `category` with a definition's declared
category. It validates a module family identifier's generic format at definition
registration, returns it as provenance, and leaves any family-specific semantic rules
to the owning module. In particular, no module family may make public `lineage` writes
valid; only internal system provenance creation may use that category.

The protected core `revisionOf` policy adds lineage-only checks: the actor is the core
record lifecycle or verified migration/repair path; both endpoints are immutable
versions in the same namespace and logical record; source is the immediate successor;
and at most one predecessor exists per successor. Public/module/import paths are
rejected before a candidate lineage write. Legacy `previous-version` aliases are
read-compatible only and must not be used as a way to author a second lineage type.

## SDLC Phase 1 checks

The SDLC catalog constrains only the predicates it declares. It makes
`work-item --decomposes--> work-item` recursive and acyclic. It defines endpoint
pairs for direct `implements` and `validates` relationships. Required evidence,
snapshot applicability, carry-forward, and cross-namespace enforcement are not
silently approximated in this phase.

## Required relationships and lifecycle gates

Creation and ordinary updates allow incomplete draft state. A rule marked `required`
is reported as a warning until a named lifecycle gate is invoked. Phase 1 documents
the mechanism and audit output but does not need to expose publish/complete/approve
commands yet.

## Schema revision compatibility and quarantine

Before a generic registration, restore, or module schema upgrade may activate, the
candidate JSON Schema is compiled with the production Draft 2020-12 validator and is
checked against current records that retain matching schema provenance. A compatible
candidate records a `compatible` revalidation report. An incompatible candidate records
an `incompatible` report plus `quarantined` findings containing normalized validation
errors, then rejects activation and retains the prior schema version as current.

Quarantine findings do not mutate immutable record versions or silently relabel records.
They are an operator-visible compatibility assessment attached to the proposed schema
revision. A forced activation or a payload-changing remediation migration requires an
explicit later policy; neither is implied by ordinary schema registration or restore.

## Error result

Blocking violations map through the existing error mapper to
`VALIDATION_FAILED`, with details including `ruleId`, `definitionLogicalId`,
`definitionRecordId`, endpoint references, and structured violations. A rejected
write must be followed by a read proving no candidate record/edge/projection exists.
