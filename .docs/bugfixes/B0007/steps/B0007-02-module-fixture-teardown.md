# B0007-02 — Repair trusted local-module fixture teardown

## Contract

Repair `sdlc_module_test.js` and any analogous module-backed audit fixture so that its
temporary trusted module source remains present while every fresh CLI teardown command
runs. The persisted installation must be removed or deactivated before the source tree is
deleted. The fixture must then verify namespace, installation, source, and generated state
absence.

The repair must preserve real trusted-source verification, fresh-process reload behavior,
integrity checks, and fail-closed rejection of missing sources. It must not disable persisted
module reload or make namespace deletion skip runtime startup.

## Affected artifacts

- `/home/michael/src/personal/vector/scripts/test/sdlc_module_test.js`;
- any shared fixture cleanup helper used by `sdlc_evidence_test.js` or similar audits;
- focused module-runtime/fixture tests;
- B0007 evidence.

## Evidence

- fresh copied SDLC module install and fresh CLI command reload;
- namespace deletion succeeds before source removal;
- a post-source-removal fresh CLI rejects the missing source when an active installation is
  deliberately retained;
- installation, namespace, temporary source, and fixture-state absence checks;
- strict `audit:sdlc-module` and `audit:sdlc-evidence` as applicable.

## Dependencies

B0007-01 provides the final aggregate harness but is not required for focused validation.
B0007-03 is required before claiming aggregate state isolation.

## Proposed commit

`B0007-02: Repair module audit source teardown ordering`

## Status

Implemented and proven on 2026-09-22. Both module-backed audits now disable their temporary
persisted SDLC installation before fresh-process namespace teardown and remove the copied
source only after teardown and absence checks. The module audit also retains an active
installation while deleting its source and proves that a fresh CLI rejects the missing source
with `MODULE_SOURCE_REJECTED`.

Evidence:

- final focused Docker run: `/tmp/b0007-02-1790039822-813271-logs/`;
- module audit: `T1`, `T2`, `N3`, `T5`, `T6`, and `T7` passed; teardown and missing-active-source
  invariants proven; 10 passed / 15 failed (remaining failures are the pre-existing
  `sdlc clarify answer` registry collision owned by B0007-06);
- evidence audit: `T1`, `T2`, and `T3` passed; fixture teardown invariant proven; its remaining
  failures are the same B0007-06 startup collision cascade;
- both audit processes exited `1` in strict mode because B0007-06 is not yet repaired;
- the bespoke Docker container and root-owned data directory were absent after the run.

Implementation commit: `abab9b2`.