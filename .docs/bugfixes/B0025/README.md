# B0025 — Establish first-class SDLC product, application, architecture, and data vocabulary
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the SDLC vocabulary so Vector can represent the complete product-realization
chain as first-class, exact-versioned records:

```text
product
  -> feature
    -> requirement
  -> application
    -> bounded-context
      -> application-interface
        -> event-contract
      -> data-domain
        -> data-store
```

The contract must support both monoliths and distributed systems while preserving the
existing generic logical-record/version, relationship-definition, carry-policy, and
module ownership boundaries.

## Defect and root-cause classification

The current SDLC model has no first-class `product` or `application` record. Phase 09
therefore uses `feature` as a product placeholder. Existing product-boundary services,
fixtures, and consumers validate product references as `logicalType: "feature"`.

The repository also contains incomplete or future-reserved vocabulary for `component`,
`release`, and `deployment`, but no complete architecture vocabulary for bounded
contexts, application interfaces, event contracts, data domains, or data stores.

This is a domain-contract and consumer-wiring defect. It is not a PostgreSQL schema
defect: the approved repair uses the generic logical-record, record-version, and
relationship persistence already owned by core. No module-private DDL is permitted.

## Scope

### In scope

1. Add first-class `product` and `application` record contracts.
2. Reconcile `feature`, `requirement`, and `component` semantics.
3. Add first-class `bounded-context`, `application-interface`, `event-contract`,
   `data-domain`, and `data-store` record contracts.
4. Define and validate product, feature, requirement, application, component,
   architecture, contract, and data relationships with explicit endpoint types,
   cardinalities, storage modes, cross-namespace posture, and carry policies.
5. Preserve release/deployment as separate application-delivery identity boundaries.
6. Update module services, fixtures, and Phase 09 consumers to require exact
   `product` references rather than feature-as-product references.
7. Prove monolith and distributed-system graph fixtures.
8. Add executable positive/negative schema and relationship validation and regenerate
   the module catalogs.

### Explicit non-goals

- No module-owned PostgreSQL DDL, migration, table, index, or private persistence path.
- No module-specific production branch under `/home/michael/src/personal/vector/src/core/`.
- No silent conversion or reclassification of persisted `feature` records into `product`
  records.
- No implicit application identity derived from a release, deployment, environment, or
  repository.
- No event broker, event delivery, deployment orchestration, or runtime API compatibility
  enforcement beyond the declared record and relationship vocabulary.
- No replacement of P7 traceability, P8 execution/review, Workflow readiness, or evidence
  authority.
- No claim that static cross-namespace relationship metadata grants runtime authorization.

## Approved semantic boundary

| Record | Meaning |
| --- | --- |
| `product` | Durable product identity and product boundary. |
| `feature` | Product capability or product slice; never the product identity. |
| `requirement` | Product/feature behavior, constraint, quality, interface, security, compliance, or other obligation. |
| `application` | Independently identifiable software system that realizes one or more products. |
| `component` | Internally owned application part such as a module, service, package, library, or API. |
| `bounded-context` | Domain boundary with explicit semantic scope and ownership. |
| `application-interface` | Callable, query, command, or integration boundary exposed by an application or bounded context. |
| `event-contract` | Immutable/versioned schema and compatibility contract for published or consumed events/messages. |
| `data-domain` | Governed business/data ownership domain. |
| `data-store` | Physical or logical persistence resource holding one or more data domains. |
| `release` | Versioned release artifact or release event; not application identity. |
| `deployment` | Environment-specific placement/execution observation; not application identity. |

A monolith is one `application` with internal `component` and possibly multiple
`bounded-context` records. A distributed system has multiple independently identifiable
`application` records connected by explicit application dependencies and contract/data
relationships.

## Relationship contract boundary

The implementation steps will freeze and implement these relationship families:

- structural: `product --contains--> feature`, existing `feature --contains--> requirement`,
  `application --contains--> component`, `bounded-context --contains--> application-interface`;
- realization/ownership: `application --realizes--> product`,
  `application --owns--> bounded-context`, `bounded-context --owns--> data-domain`;
- dependencies: `application --dependsOn--> application`, preserving existing component,
  repository, and external-dependency endpoint semantics;
- interfaces/contracts: `application --exposes--> application-interface`,
  `component --implements--> application-interface`,
  `application-interface --publishes--> event-contract`, and
  `application-interface --subscribesTo--> event-contract`;
- data persistence: `data-store --persists--> data-domain`;
- delivery boundary: release/deployment relationships remain distinct from application
  identity and are not replaced by `realizes`.

Each relationship definition must state source/target endpoint allowlists, source/target
cardinality, acyclic behavior, storage mode, cross-namespace policy, and carry policy.
Where a relationship needs one-owner semantics, `owns` supplies that constraint rather
than overloading the existing permissive structural `contains` relationship.

## Dependencies and ownership

- Existing P9-D01, P9-D13, P9-03–P9-10 contracts and their evidence remain historical
  inputs; B0025 amends the product-boundary and component representation decisions for
  future implementation.
- Generic core logical-record/version and relationship services remain authoritative.
- The `sdlc` module owns definitions, validators, commands, fixtures, and colocated tests.
- Phase 09 consumers must be updated only after the new product/application schemas and
  relationships are installed and tested.

## Numbered steps and commits

1. [B0025-C1 — Freeze vocabulary and relationship contract](steps/B0025-01-vocabulary-contract.md)
2. [B0025-C2 — Add product record schema](steps/B0025-02-product-record-schema.md)
3. [B0025-C3 — Add application record schema](steps/B0025-03-application-record-schema.md)
4. [B0025-C4 — Complete component record contract](steps/B0025-04-component-record-contract.md)
5. [B0025-C5 — Add bounded-context record schema](steps/B0025-05-bounded-context-record-schema.md)
6. [B0025-C6 — Add data-domain record schema](steps/B0025-06-data-domain-record-schema.md)
7. [B0025-C7 — Add data-store record schema](steps/B0025-07-data-store-record-schema.md)
8. [B0025-C8 — Add application-interface record schema](steps/B0025-08-application-interface-record-schema.md)
9. [B0025-C9 — Add event-contract record schema](steps/B0025-09-event-contract-record-schema.md)
10. [B0025-C10 — Add product/application structural relationships](steps/B0025-10-product-application-relationships.md)
11. [B0025-C11 — Add architecture contract/data relationships](steps/B0025-11-architecture-data-relationships.md)
12. [B0025-C12 — Preserve release/deployment identity boundaries](steps/B0025-12-release-deployment-boundary.md)
13. [B0025-C13 — Move services to exact product references](steps/B0025-13-exact-product-service-references.md)
14. [B0025-C14 — Migrate P9 consumers and topology fixtures](steps/B0025-14-p9-consumer-migration.md)
15. [B0025-C15 — Complete audits and closure evidence](steps/B0025-15-validation-and-closure.md)

## Status

The planned implementation commits C1–C14 are complete, including all seven first-class
record families, structural/realization/architecture/data relationships, exact product
service/P9 consumer migration, release/deployment boundary reconciliation, and monolith/
distributed topology fixtures. C15 records the available closure evidence.

B0025 is **not** marked `COMPLETED_EVIDENCE_DOCUMENTED`: PostgreSQL-backed module
integration suites and five PostgreSQL P9 owners could not initialize because the required
explicit database host/password arguments were unavailable in this environment. No
PostgreSQL persistence, public-CLI integration, or live-provider claim is made for those
unavailable tiers. Re-run the affected disposable-fixture owners with explicit credentials
and record fresh evidence before promoting the status.

## Research references

The design and every numbered commit description will retain these research sources:

- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/planning.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/domain-model.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/planning-review.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/decisions.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/01/relationship-catalog.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/02/domain-model.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/04/domain-model.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/sdlc_deep_research.md`
- [Requirements traceability research, S2](https://doi.org/10.1109/ICRE.1994.292398)
- [OSLC Requirements Management, S4](https://docs.oasis-open-projects.org/oslc-op/rm/v2.1/ps02/requirements-management-spec.html)
- [W3C PROV-O, S7](https://www.w3.org/TR/prov-o/)
- [Azure Event Sourcing pattern, S16](https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing)
- [SLSA provenance, S24](https://slsa.dev/spec/v1.2/provenance)
- [OSLC Resource Shape, S31](https://docs.oasis-open-projects.org/oslc-op/core/v3.0/os/resource-shape.html)
- [Martin Fowler Event Sourcing, S32](https://martinfowler.com/eaaDev/EventSourcing.html)