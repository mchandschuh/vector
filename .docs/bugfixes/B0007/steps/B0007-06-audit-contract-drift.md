# B0007-06 — Repair SDLC command collision and stale audit contracts

## Contract

Repair the duplicate `sdlc clarify answer` command registration exposed independently by
`sdlc_module_test.js` and `sdlc_evidence_test.js`. The trusted SDLC module must expose one
canonical command declaration while genuine collisions from distinct sources remain rejected.

Then repair only the confirmed stale/broken audit contracts:

- update clarification-target profile-count expectations to the current four-role contract;
- replace the human-answer successor harness’s unsafe nested language dereference with a
  bounded assertion against the current answer envelope;
- make the observed-execution aggregate bridge report child audit failure details without
  converting a passed host-observation chain into a false completion.

Do not weaken the role-policy, human-authority, Phase 02 evidence, or teardown invariants.

## Affected artifacts

- SDLC command factories/registration in `modules/sdlc/`;
- `/home/michael/src/personal/vector/scripts/test/phase8_clarification_targets_test.js`;
- `/home/michael/src/personal/vector/scripts/test/phase8_human_answer_successor_test.js`;
- `/home/michael/src/personal/vector/scripts/test/phase8_observed_execution_test.js`;
- focused module/audit tests and B0007 evidence.

## Evidence

- fresh SDLC module install/reload exposes each `sdlc clarify` and evidence help surface;
- module and evidence audits no longer report `REGISTRY_COLLISION`;
- current four-profile assertion passes;
- human answer validation reports a bounded failed assertion rather than TypeError and passes
  when the current envelope is correct;
- observed-execution bridge distinguishes child failure from host-chain proof;
- strict focused audits pass with teardown.

## Dependencies

B0007-02 and B0007-03 are required before interpreting fresh-process module/evidence results.

## Proposed commit

`B0007-06: Repair SDLC audit command and contract drift`

## Status

Completed and proven. C1 `31a1ea9` removed the duplicate static `sdlc clarify answer`
declaration while preserving generic collision rejection. C2 `56d4db2` repaired the current
four-profile, bounded human-answer, and observed-execution child-bridge contracts. C3 `332f417`
recorded fresh module/P8 evidence and isolated the remaining stale evidence fixture. C4 is the
final evidence-fixture closure commit.

Fresh strict evidence:

- `sdlc_module_test.js`: install/reload/help/facade/routing/negative-source/teardown path passed
  without `REGISTRY_COLLISION`;
- `sdlc_evidence_test.js`: all declared invariants proven, including clarification authority and
  no-mutation checks, Phase 2 matrix ownership, and source/namespace teardown;
- `phase8_clarification_targets_test.js`, `phase8_human_answer_successor_test.js`, and
  `phase8_observed_execution_test.js`: strict fresh disposable PostgreSQL runs passed;
- focused unit, syntax, diff, and registry-collision checks passed.

C4 evidence: a fresh disposable PostgreSQL `sdlc_evidence_test.js --strict` run passed every
declared invariant, including `CLARIFICATIONS_REQUIRE_HUMAN_ANSWERS`, Phase 2 matrix ownership,
and source/namespace teardown. The disposable container and data directory were absent after
cleanup.

The next sequential B0007 step is B0007-07 — live-evidence policy.