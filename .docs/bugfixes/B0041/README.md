# B0041 — Align P9-63 component-schema negative control
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair P9-63’s stale negative-control expectation after B0025 intentionally installed the
first-class SDLC component schema. Preserve P9-63’s nested component-allocation boundary:
components remain nested design-spec data for this owner, and no component logical record is
created.

## Observed defect

The fresh aggregate failed P9-63 N2 with `no first-class component schema`; the owner reports
`recordDefinition: 1` and `domainSchemas: 1`. B0025-C4 approved and installed the component
record schema, so the assertion contradicts the current vocabulary. The owner’s actual
non-goal is avoiding component record persistence, which remains true.

## Scope

- Update P9-63 wording and N2 assertion to require the approved component schema is present
  while no `component` logical record is persisted.
- Preserve nested allocation, graph rejection, readback, teardown, and no-repository scope.

## Explicit non-goals

- Do not remove the component schema or change B0025 vocabulary.
- Do not create component records, add new persistence, or weaken graph rejection.
- Do not alter semantic-search, Workflow trust paths, or live evidence.

## Numbered delivery plan

| Commit | Purpose | Affected files | Required evidence | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Align P9-63 negative control with approved schema and nested-record boundary. | P9-63 owner; B0041/current-task dossier | syntax; focused fresh owner; teardown/absence; diff check | `B0041-C1: Align P9-63 component schema control` |
| C2 | Reclassify aggregate after P9-63 correction. | B0041/current-task evidence | fresh provider-free aggregate | `B0041-C2: Validate P9-63 audit contract` |

## Status

The stale negative control was repaired in B0040-C1. Fresh focused P9-63 validation passed
with the approved component schema present and no persisted component record. Aggregate
reclassification remains pending.