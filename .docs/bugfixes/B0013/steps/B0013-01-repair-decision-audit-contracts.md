# B0013-01 — Repair P9-01/P9-02 decision-register audit drift

## Scope

Align the P9-01 and P9-02 static audits with the current authoritative Phase 09
decision/adoption ledgers. Repair the earliest owning contract or ledger, not the
assertion by weakening exactness. Preserve the policy version, authority metadata,
deferred-successor mapping, repository scope, and explicit no-runtime-claim boundaries.

Affected artifacts are limited to the relevant files under:

- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/decisions.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/decision-adoption.json`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/runtime-reuse-registry.json`
- `/home/michael/src/personal/vector/scripts/test/phase9_p9_01_close_phase_09_policy_decisions_test.js`
- `/home/michael/src/personal/vector/scripts/test/phase9_p9_02_decision_adoption_runtime_reuse_test.js`
- focused B0013 evidence documents

## Reproduction

```bash
node scripts/test/phase9_p9_01_close_phase_09_policy_decisions_test.js --strict
node scripts/test/phase9_p9_02_decision_adoption_runtime_reuse_test.js --strict
```

Observed on 2026-09-23:

- P9-01 failed exact 18-decision registration and authority/version assertions.
- P9-02 failed exact coverage of the adopted decision set.
- Other scope, boundary, non-mutation, and evidence-tier assertions passed.

## Required outcome

Both strict audits pass with exact one-to-one decision coverage. Every decision retains
its approved/deferred state, policy version, authority, downstream consumer, boundary,
and successor/blocker information. No runtime implementation or promotion claim is
introduced by this step.

## C1 design

The adoption registry is authoritative and now contains 22 decisions, including four
AgentWork amendment decisions with the exact `phase09-agentworkdefinition@1.0.0` policy
version. C1 therefore preserves those records, adds an explicit accepted-version list,
and makes both audits derive their exact expected set from the current registry. The
audits continue to reject duplicate IDs, missing table rows, unknown registry mappings,
and unrecognized policy versions.

## Validation and evidence

```bash
node scripts/test/phase9_p9_01_close_phase_09_policy_decisions_test.js --strict
node scripts/test/phase9_p9_02_decision_adoption_runtime_reuse_test.js --strict
npm run check:audit-manifest
npm run check:audit-matrix-coverage
git diff --check
```

The step is not proven until both strict audits pass after the final change and the
scoped diff shows no unrelated Phase 09 runtime changes.

## C1 evidence status

Implemented files: the Phase 09 adoption registry and the P9-01/P9-02 static audit
owners. Both strict owners, manifest/matrix checks, syntax checks, and diff review passed
on 2026-09-23. The step is `proven` at the static/contract evidence tier; it does not
prove PostgreSQL, provider, live-agent, or aggregate behavior. The scoped commit is the
next C1 action.

## Planned commit

`B0013-01: Repair Phase 09 decision audit contract drift`

## Dependencies

No dependency on B0013-02 or B0013-03. B0013-04 depends on this step’s fresh pass.
