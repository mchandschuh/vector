# B0010-01 — Adopt the versioned assumption contract

## Status

Planned. This is the documentation and authority-adoption commit; it does not implement P9-07 runtime behavior.

## Objective

Adopt the approved B0010 amendment `phase09-b0010-assumption-contract@1.0.0` in the authoritative Phase 09 decision, planning, ownership, and current-task records so the P9-07 implementation contract is no longer blocked by an unresolved representation choice.

## Contract to adopt

- Use one first-class `planning-issue` logical record family for durable planning issues.
- Introduce an assumption-only v1 contract in P9-07; P9-18 must evolve this family rather than create a competing assumption representation.
- Keep generic immutable record/version, CAS, idempotency, relationship, and temporal services authoritative; add no module-private DDL or issue table.
- Make P9-08 the owner of any `feature --contains--> planning-issue` endpoint/carry-policy change.
- Preserve P9-07 ownership of deterministic low-risk default applicability, attributed assumption creation, structured non-mutating blockers, and assumption review semantics.

## Affected artifacts

- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/decisions.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/decision-adoption.json`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/runtime-reuse-registry.json`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/planning-review.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/planning_review.md`, if this parallel planning record remains consumed
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/steps/P9-07-versioned-low-risk-defaults-as-assumptions.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/steps/P9-08-baseline-relationship-endpoint-and-carry-policy-matrix.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/steps/P9-18-planning-issue-representation-and-relationship-reconciliation.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/todo.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/audit-matrix.md`
- `/home/michael/src/personal/vector/.docs/current-task/todo.md`
- `/home/michael/src/personal/vector/.docs/current-task/notes.md`
- `/home/michael/src/personal/vector/.docs/current-task/review.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0010/README.md`

## Required changes

1. Add an explicit B0010 amendment entry with exact amendment version, authority, consumer rows, and adoption boundary.
2. Replace the stale P9-D08 deferred representation statement with the adopted planning-issue-family decision while preserving the broader P9-18 ambiguity/contradiction ownership.
3. Add the B0010 planning-issue assumption contract to the P9-07 step and identify P9-08 relationship endpoint work as outside P9-07 runtime scope.
4. Update P9-18 to reuse/evolve the P9-07 family and preserve P9-07 assumption semantics.
5. Change P9-07 from `blocked` to `planned` only after the adoption record is complete; do not mark it implemented or proven. Keep P9-08 planned and successor-gated.
6. Replace the historical blocked current-task dossier with a fresh P9-07 implementation dossier only after preserving the prior blocked state in Git history. The fresh dossier must contain the B0010 amendment as an exact prerequisite and a new numbered P9-07 implementation plan.
7. Correct B0010's canonical header to `# B0010 — ...` followed immediately by `## STATUS: DESIGNED` if the README is included in this commit.

## Dependencies and authority

- B0010 README decisions D1–D8.
- Proven P9-06 predecessor commit `3144d00`.
- Existing P9-D05 policy `phase09-policy-decisions@1.0.0`.
- Phase 02 generic record/version/mutation/relationship contracts.
- Human-policy and module:sdlc planning authority. This step must not invent a different policy version or runtime authority.

## Validation

```bash
git diff --check
node scripts/test/phase9_p9_01_close_phase_09_policy_decisions_test.js
node scripts/test/phase9_p9_02_decision_adoption_runtime_reuse_test.js
node scripts/check_audit_matrix_coverage.js \
  --matrix .docs/workflows/sdlc/phases/09/audit-matrix.md \
  --manifest scripts/test/audit-manifest.json
```

Evidence tier: documentation/authority review and static decision-adoption checks. This commit must not claim runtime, schema, PostgreSQL, CLI, or audit evidence.

## Planned commit

```text
B0010-01: Adopt versioned assumption contract
```

## Stop conditions

Stop if the amendment cannot be recorded without silently changing P9-D05, P9-D18, P9-08 ownership, P9-18 ownership, or the historical blocked evidence. Do not begin schema/runtime work until this commit is complete.