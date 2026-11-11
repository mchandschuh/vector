# B0012 — Repair atomic requirement relationship provenance identity
## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Repair the P9-14 atomic criterion/requirement mutation path so the public SDLC
command can persist its governed `feature --decomposes--> requirement` edge.

## Observed defect

The sourced strict PostgreSQL P9-14 owner failed its positive path with:

```text
23514: new row for relation "relationships" violates check constraint
"chk_relationships_provenance_identifiers"
```

The failure occurred after the generic mutation plan had created the requirement
candidate and advanced the allocator candidate. Rollback and teardown passed.

## Root cause and owner

The SDLC service built the requirement logical ID as
`requirement:<product-logical-id>:<source-idempotency-key>`. Colons are valid in
the generic record identity path but are not valid in the governed relationship
provenance identifier contract. The relationship coordinator was already the
runtime writer and correctly supplied exact endpoint and definition provenance;
the invalid module-generated target identity caused the database constraint
rejection.

## Repair

Derive `requirement-<sha256-prefix>` from the canonical namespace, product logical
ID, and source idempotency key. This preserves deterministic exact retries while
accepting arbitrary caller key presentation and satisfying the stable identifier
grammar used by governed relationship provenance.

## Validation contract

```bash
npx vitest run modules/sdlc/tests/unit/AtomicCriterionRequirementMutationService.test.ts
set -a; source .env; set +a
npm run prepare:test-db
npm run audit:phase9-p9-14-atomic-criterion -- --strict
```

The strict owner must prove positive persistence, replay/conflict, concurrent
allocation, injected rollback, invalid-input rejection, relationship/receipt
readback, and teardown absence before P9-14 promotion.

## Status

The identifier repair, bounded whole-plan CAS retry, product validation ordering,
owner readback corrections, and focused regressions are complete. Fresh sourced
PostgreSQL strict owner evidence passed all atomic, replay/conflict, concurrency,
rejection/readback, rollback, teardown, and absence criteria. The P9-14 final gate
also passed; the final module suite passed 84 files/417 tests and the P9-13
predecessor owner passed; P9-15 remains unopened.