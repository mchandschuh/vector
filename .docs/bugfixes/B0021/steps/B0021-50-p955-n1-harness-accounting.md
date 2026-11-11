# B0021-50 — Repair P9-55 N1 rejection accounting

## Investigation finding

The 2026-09-26 aggregate run reached `audit.phase9.p9-55-architecture-driver-scenario-structure`
and failed only step N1. The technology-selection rejection and stale-source rejection both
passed. The failing assertion compared one count snapshot taken before both rejection cases with
a final snapshot taken after the audit intentionally advanced the requirement source to create a
stale reference.

That source-version update is legitimate fixture preparation, not a mutation caused by either
rejected command. The audit therefore reported a harness-accounting failure rather than a product
mutation defect.

## Investigation evidence

- Aggregate log: `/home/michael/src/personal/vector/audit.log`, P9-55 N1.
- `technology rejected`: passed with `UNKNOWN_FIELD`.
- `stale source rejected`: passed with `SOURCE_STALE`.
- `rejections non-mutating`: failed because the expected source successor changed the final
  record count relative to the initial baseline.
- Focused unit suite before repair: `ArchitectureDriverScenarioService.test.ts`, 6/6 passed.

## Planned repair

Snapshot state immediately before and after each rejected command. Preserve the intentional
requirement successor between the two cases, and compare the stale rejection against the
post-successor baseline rather than the pre-successor baseline.

## Planned commits

1. Investigation documentation: record the reproduced N1 harness-accounting defect and evidence.
2. Repair and evidence: correct the P9-55 N1 audit accounting, run focused/unit/type/syntax checks,
   and record the fresh PostgreSQL owner result.

## Repair

The N1 audit now snapshots counts immediately before and after the technology-selection rejection,
then snapshots again immediately before and after the stale-source rejection. The intentional
requirement successor update is no longer included in either rejection's mutation comparison.

## Focused validation

- Fresh PostgreSQL fixture with explicit `--db-*` arguments: P9-55 H1/B1/B2/N1/B3/T1/T2 passed;
  all seven invariants passed; `P955_EXIT=0`.
- `npm test -- --run modules/sdlc/tests/unit/ArchitectureDriverScenarioService.test.ts`: 6/6 passed.
- `node --check scripts/test/phase9_p9_55_architecture_driver_scenario_structure_test.js`: passed.
- `npm run typecheck -- --pretty false`: passed.
- `git diff --check`: passed.
- Fresh post-repair strict aggregate: `npm run audit:log-all --strict` selected 157 audits;
  156 passed, 0 failed, and 1 permitted `audit.phase8-final-gate` live-evidence block remained;
  exit 1 with `container_absent=true data_absent=true evidence_absent=true`. P9-55 passed in
  this aggregate, including N1 and all seven invariants.

Repair commit: `f10b387`: `B0021-50 repair P9-55 N1 harness accounting`.