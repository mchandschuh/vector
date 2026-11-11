# B0010-03 — Implement deterministic default applicability

## Status

Planned. This step is provider-free evaluator behavior only; it does not persist assumptions or create relationships.

## Objective

Implement B0010-D3 and B0010-D4 as a deterministic, fail-closed applicability evaluator whose output is sufficient for the lifecycle service to decide whether an assumption may be materialized.

## Proposed artifacts

- `/home/michael/src/personal/vector/modules/sdlc/src/LowRiskDefaultApplicabilityService.mjs`
- `/home/michael/src/personal/vector/modules/sdlc/tests/unit/LowRiskDefaultApplicabilityService.test.ts`
- A narrowly scoped canonicalization helper only if an existing core helper cannot be reused

## Input and output contract

Inputs must include the exact current product/feature reference, adopted policy ID/version/digest, stable policy `defaultId`, and every exact source/input reference consulted by the policy rule. The evaluator computes a canonical input digest.

The evaluator may return `eligible-low-risk` only when the adopted policy positively establishes eligibility. Absence of a recognized risk signal is never eligibility. Agent/model confidence is never an input.

Blocked output must be structured, deterministic, and non-mutating with:

- `outcome: blocked`;
- exact policy identity;
- `defaultId`;
- exact input refs and input digest;
- ordered closed reason codes;
- `requiredAction`.

The minimum reason vocabulary is:

```text
POLICY_NOT_ADOPTED
POLICY_VERSION_MISMATCH
APPLICABILITY_UNCLASSIFIED
APPLICABILITY_AMBIGUOUS
MATERIAL_RISK
INPUT_STALE
UNAUTHORIZED
```

P9-07 must not implement the later P9-20 classification system. It may consume a later exact classification input when that contract exists.

## Dependencies and boundaries

- B0010-02 schema contract.
- Existing policy/version and exact-reference utilities.
- P9-D05 and B0010-D3/D4.

The evaluator must not open a transaction, mutate records, call an agent/provider, create a relationship, infer facts from prose, or create a planning issue for a blocked evaluation.

## Validation

Focused tests must cover positive matching policy, missing adoption, policy/version mismatch, ambiguity, unclassified context, material risk, stale input, unauthorized actor, canonical digest stability, closed reason ordering, ignored model confidence, and zero mutation on blocked outcomes.

```bash
npm test -- --runInBand modules/sdlc/tests/unit/LowRiskDefaultApplicabilityService.test.ts
npm run typecheck
npm run lint
git diff --check
```

Evidence tier: deterministic unit/provider-free evidence only. Durable application and CLI evidence belong to later steps.

## Planned commit

```text
B0010-03: Implement deterministic default applicability
```

## Stop conditions

Stop if evaluator behavior depends on agent confidence, treats missing risk evidence as low risk, mutates persistence, or silently converts blocked applicability into an assumption.