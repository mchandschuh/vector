# B0025-C1 — Freeze vocabulary and relationship contract

## Status

Proven in commit `b344db9` after the scoped documentation/decision review, strict P9-01
policy audit, post-commit inspection, and clean-worktree verification. This step contains
no schema, runtime, service, fixture, catalog, SQL, or migration implementation.

## Objective

Replace the feature-as-product planning assumption with an explicit first-class SDLC
product/application/architecture vocabulary contract before implementation begins.

## Approved contract

### Record meanings

- `product` is the durable product identity and boundary.
- `feature` is a product capability or slice.
- `requirement` is a product/feature obligation or constraint.
- `application` is an independently identifiable product-realizing software system.
- `component` is an internal application part; a monolith is one application with
  internal components.
- `bounded-context` is an explicit domain boundary owned by an application.
- `application-interface` is an application or context integration boundary.
- `event-contract` is an immutable/versioned message contract, not an execution event.
- `data-domain` is a governed data ownership domain.
- `data-store` is a physical/logical persistence resource.
- `release` and `deployment` remain separate delivery/placement concepts and never
  become application identity.

### Monolith and distributed-system semantics

Monolith fixture shape:

```text
product -> application -> component(s)
                    -> bounded-context -> application-interface
                                        -> data-domain -> data-store
```

Distributed fixture shape:

```text
product -> application A
        -> application B
        -> application C

application A --dependsOn--> application B
application B --dependsOn--> application C
```

Applications remain independently identifiable even when they realize the same product.

### Relationship matrix

| Predicate | Source types | Target types | Cardinality | Storage | Carry policy | Scope |
| --- | --- | --- | --- | --- | --- | --- |
| `contains` | `product`, existing structural sources | `feature`, existing targets | preserve existing many:many | direct | `untilInvalidated` | Extend only with approved product/application endpoints. |
| `realizes` | `application` | `product` | many:many | direct | `untilInvalidated` | Product realization, not deployment. |
| `dependsOn` | existing sources, `application` | existing targets, `application` | many:many | direct | `revalidate` | Preserve current component/repository/dependency semantics. |
| `contains` | `application`, `bounded-context` | `component`, `application-interface` | many:many | direct | `untilInvalidated` | Structural membership. |
| `owns` | `application`, `bounded-context` | `bounded-context`, `data-domain` | many:one | direct | `revalidate` | One owner is explicit. |
| `exposes` | `application` | `application-interface` | many:many | direct | `revalidate` | Public application boundary. |
| `implements` | existing component sources | existing targets, `application-interface` | many:many | direct | `revalidate` | Extend only after endpoint compatibility review. |
| `publishes` | `application-interface` | `event-contract` | many:many | direct | `revalidate` | Contract publication. |
| `subscribesTo` | `application-interface` | `event-contract` | many:many | direct | `revalidate` | Contract consumption; not generic component dependency. |
| `persists` | `data-store` | `data-domain` | many:many | direct | `revalidate` | Physical/logical persistence relation. |

The existing structural `contains` definition remains many-to-many for compatibility;
one-owner constraints are expressed through `owns`. Exact endpoint cardinalities and
cross-namespace policies will be validated by the relationship-definition contract in
B0025-C10/C11.

### Compatibility and migration

- Existing feature records remain valid feature records.
- A feature reference supplied where a product reference is required is rejected.
- No persisted record is silently reclassified from `feature` to `product`.
- Any compatibility reader or migration must be explicit, versioned, non-mutating on
  rejection, and covered by a later B0025 step.
- Existing P9 services must migrate to exact product references only after product schema
  and relationship evidence exists.

## Affected artifacts

- `/home/michael/src/personal/vector/.docs/bugfixes/B0025/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0025/steps/`
- `/home/michael/src/personal/vector/.docs/current-task/{todo,notes,review}.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/decisions.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/decision-adoption.json`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/domain-model.md`

No module runtime or persistence artifact is in scope for C1.

## Research references

- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/planning.md` — runtime reuse and product-to-architecture progression.
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/domain-model.md` — representation matrix and relationship governance.
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/planning-review.md` — product-boundary reuse, component identity, dependency/carry policy, and repository scope.
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/decisions.md` — existing P9-D01/P9-D13 authority boundaries being amended.
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/01/relationship-catalog.md` — catalog status and endpoint/carry-policy requirements.
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/02/domain-model.md` — module-owned SDLC contracts and exact references.
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/04/domain-model.md` — existing component dependency, interface, release, and deployment vocabulary.
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/sdlc_deep_research.md` — sections 1, 9.1, 11.2, and bibliography [S2], [S4], [S7], [S31].
- https://doi.org/10.1109/ICRE.1994.292398
- https://docs.oasis-open-projects.org/oslc-op/rm/v2.1/ps02/requirements-management-spec.html
- https://www.w3.org/TR/prov-o/
- https://docs.oasis-open-projects.org/oslc-op/core/v3.0/os/resource-shape.html

## Validation

Evidence tier: documentation review and manual architecture/source inspection.

Required checks before commit:

```bash
node --check /home/michael/src/personal/vector/scripts/test/phase9_p9_01_close_phase_09_policy_decisions_test.js
node --input-type=module -e "JSON.parse(await import('node:fs/promises').then(({readFile}) => readFile('/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/decision-adoption.json', 'utf8'))); console.log('decision-adoption JSON valid')"
git -C /home/michael/src/personal/vector diff --check
```

Also inspect the scoped diff and verify no schema, source, test, SQL, migration, or
catalog artifact changed.

## Evidence recorded

- `b344db9` contains the C1 contract, B0025 README, all 15 step plans, current-task
  dossier, P9 decision adoption, decision register, and Phase 09 domain-model amendment.
- `node --check scripts/test/phase9_p9_01_close_phase_09_policy_decisions_test.js` passed.
- `node scripts/test/phase9_p9_01_close_phase_09_policy_decisions_test.js --strict` passed
  H1/B1/B2/N1/T1 and all invariant summaries.
- Decision-adoption JSON parsing passed, all 15 step links resolved, and `git diff --check`
  passed.
- Post-commit `git status`, `git log`, and `git show --stat --summary b344db9` confirmed
  the expected clean boundary.

## Planned commit

```text
B0025-C1: Freeze SDLC product and application vocabulary contract
```

Commit body must include the research references above, the amended P9-D01/P9-D13/P9-D21
decision boundary, the exact relationship matrix, and the explicit no-runtime/no-DDL
scope.