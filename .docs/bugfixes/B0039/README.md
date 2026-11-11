# B0039 — Admit product-to-requirement decomposition
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the installed SDLC relationship contract exposed after B0038 migrated Phase 09
owners to first-class product identity. Exact product-bound services create and read a
governed `product --decomposes--> requirement` edge, but the active `decomposes` policy
currently rejects `product` as a source logical type.

## Observed defect

Fresh focused PostgreSQL validation from B0038 run
`b0038-c1-focused-1790869999-4043843` passed P9-36, P9-37, and P9-56 after fixture
migration. P9-14, P9-15, P9-17, P9-58, P9-59, P9-65, and P9-66 reached the migrated
product path and failed with:

```text
RelationshipContractValidationError: Source logical type is not allowed by the resolved definition.
```

The SDLC `decomposes` artifact allows `feature`, `requirement`, and `work-item` sources,
but not `product`. B0025-C13 migrated production services to exact product references and
the Phase 09 domain model requires product-scoped requirements. The existing independent
source/target allowlists cannot express the necessary narrow exception without also
admitting unrelated `product -> work-item` edges.

## Scope

- Add a generic core `allowedEndpointPairs` relationship-policy constraint.
- Preserve existing source/target allowlist behavior and all existing decomposes pairs.
- Add only `product -> requirement` to the SDLC decomposes policy.
- Add core and SDLC regression coverage for accepted/rejected endpoint pairs.
- Regenerate core schema extracts and generated module catalogs where applicable.
- Rerun the B0038 owners blocked by this contract.

## Explicit non-goals

- Do not weaken product exact-reference validation or reintroduce feature-as-product compatibility.
- Do not change product schemas, production lifecycle services, migrations, database tables,
  Workflow authority, agent authority, or provider/live behavior.
- Do not admit `product -> work-item` or widen unrelated SDLC relationship predicates.
- Do not claim P9-76/P9-80 promotion from this focused contract repair.

## Numbered delivery plan

| Commit | Purpose | Affected files | Required evidence | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Add generic endpoint-pair policy support and the SDLC product-to-requirement contract. | core relationship types/validator/schema; SDLC decomposes definition; unit tests; B0039/current-task dossier | focused core/module tests; definition audit; schema extracts; module catalog; typecheck; diff check | `B0039-C1: Admit product requirement decomposition` |
| C2 | Revalidate B0038 owners and classify the next remaining blockers. | B0039/current-task evidence; B0038/B0039 records | fresh disposable PostgreSQL owners with teardown/absence | `B0039-C2: Validate product decomposition contract` |

## Status

The production contract defect was repaired in B0039-C1. The generic endpoint-pair
constraint, SDLC product-to-requirement policy, focused regressions, core schema extract,
and generated catalog all pass their static/module-contract checks. B0039-C2 also passed
all eight dependent PostgreSQL owners on fresh fixture run
`b0039-c2-focused-1790870560-4060505` with clean teardown/absence. P9-76 remains
`STOP_BLOCKED` until fresh aggregates, live evidence, and promotion gates pass.