# Step P8-20 — Publish the Phase 08 audit matrix and final gate

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-20`. Workflow mapping: final gate and §§57–59.

Prerequisites: Every P8-01 through P8-19 blocking/required row is implemented with fresh named evidence, including
separate P8-18 JavaScript and P8-19 Python strict real-agent fixture results. This is evidence/matrix/promotion work,
not a place to implement missing runtime behavior. Reopen and fix any gap in its owning row; do not reinterpret the gate
to force Phase 08 closure.

## Required reading

1. [`../todo.md`](../todo.md) P8-01 through P8-20, coverage register, dependency chain, all audit invariants, explicit
   deferrals, and Phase 08 status/promotion wording.
2. Every Phase 08 step prompt and its final dossier/commit/evidence; focus on dedicated audit owners required by P8-02
   through P8-19 and P8-01 decisions/adoption static audit.
3. [`../../06/audit-matrix.md`](../../06/audit-matrix.md), [`../../06/steps/P6-11-audit-matrix-and-phase-gate.md`](../../06/steps/P6-11-audit-matrix-and-phase-gate.md),
   [`../../07/audit-matrix.md`](../../07/audit-matrix.md), and [`../../07/steps/P7-12-audit-matrix-and-phase-gate.md`](../../07/steps/P7-12-audit-matrix-and-phase-gate.md).
4. `scripts/test/audit-manifest.json`, `scripts/check_audit_matrix_coverage.js`, related matrix tests, package audit/full
   suite commands, module catalog/schema/help/availability checks, and process fixture/credential/redaction rules.
5. P8-18/P8-19 real-agent operator runbooks/results and P8-16 recovery/P8-17 review audits. The direct automation
   prototype and old P7 simulated fixture are context, not Phase 08 final-gate evidence.

## Objective

Publish the authoritative Phase 08 audit matrix and manifest ownership, then run an isolated final gate that may promote
only runtime-proven, installed, discoverable, portable, and strictly audited Phase 08 capabilities. Each claimed
invariant and every P8 row must identify an executable owner, fixture type, stable operation IDs, exact assertions,
non-goals, evidence command/result/date, and recovery/teardown expectation. A matrix row with contributing tests but no
dedicated executable owner remains planned/partial and blocks any claim requiring it.

The final gate confirms the complete bounded durable reference path while preserving all declared deferrals: no arbitrary
queue API, remote transport/MCP installation, notifications, transcript continuation, parent/child agents, fleet/
concurrent writers, production deployment, or generic language support may be promoted through aggregate success.

## Required matrix and gate contract

Create `phases/08/audit-matrix.md` plus matching `scripts/test/audit-manifest.json` entries and any narrowly necessary
coverage checker support. Matrix/manifest must distinguish static/contract/unit proof from strict fresh-process
PostgreSQL, real-Git, fake-SDK, synthetic-module portability, and opt-in live-model evidence. It must not make offline
aggregate suites implicitly invoke paid/live providers.

At minimum assign stable matrix rule IDs and dedicated executable owners for:

1. P8-01 adoption/closed terms and P8-02 bounded command provenance/intake rejection.
2. P8-03 profile/capability identity/version portability, P8-04 worker grants, and P8-05 deterministic capability claim/
   competing-worker authorization.
3. P8-06 wait/condition no-lease linkage, P8-07 SDLC role/clarification target/successor policy, and P8-08 bounded
   reconciliation/condition-triggered projection—not arbitrary `enqueue(task)`.
4. P8-09 runner DTO façade/redaction, P8-10 trusted descriptor admission/portability, P8-11 pinned manifest/pull worker,
   and P8-12 restricted Cline tool/heartbeat containment.
5. P8-13 agent question/inbox/wait authority, P8-14 human answer/successor/requeue, P8-15 host-observed Git/Phase 02
   candidate receipts, P8-16 terminal/crash/unknown-effect recovery, and P8-17 independent review dispatch/self-review
   rejection.
6. P8-18 JavaScript and P8-19 Python separate opt-in real-agent end-to-end proofs, each with provider/model/configuration
   provenance, authority-negative operations, bounded telemetry, and final durable/filesystem/session absence.
7. Cross-cutting availability/help/catalog/schema/module portability, migration inventory/backward compatibility where
   applicable, no module DDL, secret/redaction boundary, and deferred-scope/authority negative scans.

Every manifest entry must name existing executable script, supported mode, matrix rule IDs, invariant IDs, non-goals, and
fixture step IDs. The coverage checker must reject missing/duplicate/unknown matrix mapping, matrix “Implemented” without
an owner, owner not run/strict-capable where required, unlisted implemented audit script, stale P8 row references, or a
composite claim with only unrelated contributing evidence.

## Numbered delivery steps

1. **Inventory and classify evidence.** Re-read every P8 row and implementation diff/dossier. For each assertion record
   status (`implemented` only after fresh proof; otherwise planned/partial), generic/core/module/runner owner, required
   evidence tier, executable audit ID/script/operation IDs, prerequisites, fixtures, negatives, recovery, and non-goals.
   Route a missing test/audit/migration/contract to its owning P8 row rather than adding undocumented gate behavior.
2. **Publish matrix and manifest mapping.** Add Phase 08 matrix with a clear promotion rule, deferred-invariant ledger,
   exact audit mapping, live-provider isolation, and no-overclaim language. Register all new P8 audits in the central
   manifest; preserve existing Phase 06/07 mappings and make aggregate audit selection report rather than conceal skipped
   live-provider evidence. Extend generic coverage validation only through stable declarative metadata.
3. **Add final-gate orchestrator/audit.** Implement a dedicated isolated aggregate runner/runbook that preflights module
   availability/help/catalog/schema/migration and test environment, runs static/contract/unit/strict PostgreSQL/Git/fake
   SDK audits in appropriate isolated resources, and separately requires recorded successful opt-in P8-18/P8-19 run IDs.
   It must print safe per-rule evidence/absence and fail closed on missing, stale, skipped, blocked, or mismatched proof.
4. **Run final evidence and review.** After the last runtime change, rerun every affected row-level audit, required Phase
   06/07/Phase 02 regressions, module portability/load and schema/catalog/help checks, matrix/manifest checks, boundary
   scans, P8 aggregate audit, and both real-agent fixtures under their explicit controlled procedure. Inspect provider/
   model/run metadata without exposing secrets. Repeat strict fixture teardown/absence proof and capture exact commands,
   dates, revisions, and outcomes in the Phase 08 dossier/matrix.
5. **Promotion decision.** Mark a P8 row and Phase 08 promoted only if all required evidence is fresh after final relevant
   edits and every asserted composite invariant has a dedicated executable owner. If any check is unavailable/fails or a
   live provider cannot be run, retain `implemented-unproven`/`blocked` and explicitly list the gap; never substitute an
   old P7 simulation, a unit test, direct prototype, or a model claim.
6. **Validate and commit.** Run final-gate checks, `npm run check:audit-manifest`, `npm run check:audit-matrix-coverage`,
   full declared aggregate suite, scoped status/diff review, and `git diff --check`; update permanent Phase 08 ledger,
   matrix, audit manifest, and current-task dossier with truthful evidence before one evidence-only scoped commit.
   **Proposed commit message:** `P8-20: Record Phase 08 final gate evidence`

## Implementation notes

- Phase 07’s aggregate gate remained `implemented-unproven` despite broad passing results because one composite matrix
  rule lacked a dedicated executable owner. Apply that standard strictly: aggregate success never fills a missing owner.
- P8-18/P8-19 require live model credentials/cost/network and must be opt-in. The final matrix must make their required
  status visible without causing normal developer test runs to contact a provider.
- P8-20 may add matrix/manifest/orchestration documentation and validation metadata only. Any discovered lifecycle,
  runner, profile, persistence, or audit scenario defect belongs in the earliest owning P8 item and invalidates affected
  evidence until rerun.

## Explicit non-goals

Do not implement deferred transport/session continuation/fleet/deployment features, hide unavailable live-agent evidence,
upgrade direct prototype status, alter a row's behavior merely to satisfy a matrix check, or promote Phase 08 with missing,
stale, simulated-only, non-strict, or unowned composite proof.

## Definition of done

`P8-20` is `proven` only when the published Phase 08 matrix and central manifest give every implemented P8 assertion a
fresh dedicated executable owner, all row/aggregate/portability/authority/teardown checks pass at their required tier,
both separately isolated real-agent language fixtures are recorded successfully, deferred scope remains explicitly
unpromoted, and final scoped documentation/evidence review supports an honest Phase 08 promotion decision.
