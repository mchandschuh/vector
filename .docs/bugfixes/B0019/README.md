# B0019 — Make P9 requirement-author references explicit and versioned
## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Ensure the P9 requirement-author agent receives enough exact information to construct valid
`affectedRefs` tool arguments. The model-facing context and tool schema must use structured JSON
qualified record-version references containing `namespace`, `logicalId`, `recordId`, and `version`.

## Observed defect

P9 run `p9-requirement-author-1790286653-1225297` showed the model
`requirement@rec_669xQPuDlvx1B5MqFm2eIj`, while the host validator required a namespace-qualified
reference and compared strings exactly. The model first submitted `product` plus the requirement,
then submitted the visible requirement reference alone; both were rejected as
`AFFECTED_REF_OUT_OF_SCOPE`. The prompt did not expose the common namespace, record version, or
the exact host-authorized reference set.

## Required outcome

1. Use one structured qualified record-version reference shape everywhere in this contract:
   `{ namespace, logicalId, recordId, version }`.
2. Render a compact JSON context index with the common namespace, reference shape, all relevant
   records, and the exact `allowedAffectedRefs` set.
3. Return the same exact structured references from the bounded-context tool result.
4. Validate proposal `affectedRefs` by complete tuple equality, including version; reject strings,
   missing fields, wrong namespaces, wrong record IDs, and wrong versions.
5. Preserve the existing authority boundary: proposal validation remains deterministic,
   non-persistent, and non-finalizing.
6. Rerun the provider-backed P9 owner and inspect the final private conversation JSONL. If it
   fails, classify the failure separately from the reference-contract result and preserve receipt
   gating.

## Boundaries

- Keep the existing requirement-author operation/profile IDs unless a compatibility failure proves
  an explicit version bump necessary; the payload schema is the defect being corrected.
- Do not accept both strings and objects in the same request schema.
- Do not weaken tool authorization, manifest expiry, lease/session checks, receipt validation, or
  teardown to obtain a passing audit.
- Keep promotion-safe logs and private conversation logs separate.
- Do not change generic core behavior for an SDLC-specific reference contract.

## Steps

| Step | Scope |
| --- | --- |
| B0019-01 | Structured qualified record-version reference utility, schema, context rendering, and deterministic validator |
| B0019-02 | P9 runtime/tool result wiring and module regression tests |
| B0019-03 | Focused validation, fresh provider-backed P9 run, final conversation inspection, and resolution evidence |

## Planned validation

```bash
npm test -- --run modules/sdlc/tests/unit/RepositoryBoundPlanningWorkflowContextProvider.test.ts modules/sdlc/tests/unit/RequirementAuthorProposalService.test.ts tests/unit/modules/AgentToolDefinitions.test.ts
npm run typecheck
node --check modules/sdlc/src/QualifiedRecordVersionRef.mjs
node --check scripts/test/requirement_author_live_runtime.mjs
node --check scripts/test/phase9_requirement_author_live_test.js
git diff --check
```

## Current status

Implementation and required evidence are complete across commits `0dba4aa`, `623febc`, and
`dfeb1d2`. The final provider-backed P9 run
`p9-final-b0019-1790288564-1272281` accepted a structured versioned proposal, produced a valid
safe event-log receipt, passed all owner checks, and verified teardown. The private conversation
artifact is retained separately for operator review.

Two intermediate defects were found and corrected during the rerun sequence:

1. Embedded copies of the reusable reference schema shared an absolute `$id`, causing duplicate
   schema resolution before host invocation. Commit `623febc` removed the embedded `$id`.
2. The P9 owner omitted the promotion-safe `eventLog` descriptor from its receipt. Commit
   `dfeb1d2` wired the existing safe event logger through receipt creation without placing raw
   conversation content in the receipt.