# B0008 — Repair P9-04 product-boundary representation contract

## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Resolve the blocking Phase 09 P9-04 product-boundary representation defect. Existing
`feature` is the correct primary reuse candidate and its `contains`/`decomposes`
relationships are compatible, but its installed schema cannot express the required
product-boundary facts as closed schema-addressable fields.

B0008 will design and implement the smallest backward-compatible `feature` schema
evolution, prove legacy feature usage and relationship compatibility, add dedicated
P9-04 regression evidence, and revalidate P9-04. It must not silently introduce a new
logical type or use narrative `scope`/open `extensions` as a substitute for the
required contract.

## Confirmed defect

P9-04 commit `0ffb31a` recorded `STOP_BLOCKED` after a strict fail-closed audit. The
current `/home/michael/src/personal/vector/modules/sdlc/schemas/definitions/records/sdlc-record-feature.definition.json`
payload exposes only:

- `status`;
- `owner`;
- `priority`;
- narrative `scope`;
- namespaced `extensions`.

P9-04-I1 requires schema-addressable representation for:

- intended users;
- desired outcome;
- v1 inclusions;
- explicit exclusions;
- authority;
- repository disposition.

The existing `contains` and `decomposes` definitions already admit `feature` endpoints
and use `untilInvalidated` carry policy. P8 bounded intake already seeds `feature` for
`input-product` and `input-scope`, so any repair must remain backward-compatible.

## Reproduction evidence

The pre-B0008 P9-04 audit passed the relationship, identity, and blocker assertions but
reported the missing fields:

```text
PASS B1: contains/decomposes feature endpoint and carry-policy compatibility
PASS B2: generic logical identity/version distinction
PASS N1: feature schema lacks required boundary fields today
PASS T1: no default, repository, or schema side effect
PROVEN P9_04_I2_RELATIONSHIP_COMPATIBILITY_OR_BLOCKER
PROVEN P9_04_I3_IDENTITY_VERSION_DISTINCT
STOP_BLOCKED: feature schema lacks required product-boundary fields
```

Source evidence:

- P9-04 current-task dossier and commit `0ffb31a`;
- `sdlc-record-feature.definition.json`;
- `sdlc-relationship-contains.definition.json`;
- `sdlc-relationship-decomposes.definition.json`;
- `scripts/test/phase8_bounded_intake_test.js`;
- P9 planning review product-boundary analysis.

## Repair boundary

### In scope

1. Freeze a compatible structured `feature` boundary contract before schema edits.
2. Add optional structured fields that preserve all existing valid feature records.
3. Add descriptions, positive examples, negative examples, and executable validation.
4. Regenerate/check the module catalog and run module/schema regressions.
5. Revalidate P9-04’s invariants/use cases and update Phase 09 status truthfully.

### Explicit non-goals

- No module-private PostgreSQL DDL or migration.
- No new `product-boundary` table or logical type unless C1 explicitly proves feature
  evolution is incompatible and obtains an approved replacement decision.
- No broadening of `change-request` or `feature` meanings through opaque prose.
- No automatic product defaults; P9-07 owns that concern.
- No requirements, acceptance criteria, architecture, repository binding, scoped work,
  Workflow target, queue, agent, or P9-05 intake canonicalization implementation.
- No live-provider evidence claim.

## Security and authority boundaries

- Boundary facts remain human/policy-attributed; schema validity is not approval.
- Repository disposition must distinguish unbound discovery from exact repository/branch
  binding and must not create Workflow eligibility.
- Existing generic record/version, mutation-plan, relationship, and temporal services
  remain authoritative.
- No raw credentials, provider output, prompts, or sensitive context belong in B0008.

## Dependencies

- P9-04 blocked owner commit `0ffb31a`.
- P9-03 proven predecessor `ddf7cca`.
- P9-01/P9-02 policy and runtime-reuse commits `8db0678`, `58c86ec`, and `f281ede`.
- `.cline/skills/schemas/SKILL.md` and `.cline/skills/domain-module-development/SKILL.md`.
- Existing P8 feature usage and the installed relationship definitions.

## Numbered steps and commits

1. [B0008-01 — Design compatible feature product-boundary contract](steps/B0008-01-compatible-feature-boundary-contract.md)
   — freeze field semantics, compatibility, authority, repository disposition, examples,
   and implementation ownership before edits.
2. [B0008-02 — Add backward-compatible feature boundary schema](steps/B0008-02-feature-schema-evolution.md)
   — implement schema/catalog changes and focused schema/module regression evidence.
3. [B0008-03 — Add product-boundary regression audit](steps/B0008-03-product-boundary-regression-audit.md)
   — update the strict P9-04 owner and evidence mapping after the schema change.
4. [B0008-04 — Revalidate and close P9-04](steps/B0008-04-p9-04-revalidation-and-close.md)
   — rerun all affected evidence, update P9-04/B0008 status, and allow P9-05 only if
   every blocking/required criterion is proven.

## Planned commit ledger

| Commit | Step | Outcome | Status |
| --- | --- | --- | --- |
| `B0008-01` | compatible contract design | Approved, implementation-ready structured feature-boundary contract | proven (`42f5b4d`) |
| `B0008-02` | feature schema evolution | Backward-compatible schema/catalog implementation with schema evidence | proven |
| `B0008-03` | regression audit | Strict P9-04 audit proves positive/negative boundary behavior and authority boundaries | proven |
| `B0008-COR1` | design-brief regression correction | Register trusted core common-types schema in the Phase Six schema-example test harness | proven (`a7d2ff8`) |
| `B0008-04` | P9-04 closure | Fresh P9-04 evidence and truthful Phase 9 transition decision | proven |

## Status

B0008-01 design is proven in commit `42f5b4d`; B0008-02 schema implementation is proven
in `afe42e6`; B0008-03 regression audit is proven in `a9920f7`; B0008-COR1 is proven in
`a7d2ff8`; and final B0008-05 evidence is recorded in the closure commit. The fresh
disposable-fixture run passed 73 module test files / 356 tests, all P9-01 through P9-04
audits, definitions/catalog checks, affected P8 strict audits, typecheck, lint, manifest,
matrix checks, and verified container/data teardown. P9-04 is proven. P9-05 remains
planned and was not opened.