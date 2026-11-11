# B0024-05 — Validate focused, audit, and live boundaries

## Objective

Prove the new generic behavior after the final relevant change and classify the fresh
provider-backed P9-76 result honestly.

## Required work

1. Run focused unit and type checks.
2. Run Phase 08 descriptor/manifest/Cline audits and Phase 09 ledger checks.
3. Run fresh provider-free P9-78/P9-79 checks where required by the current dossier.
4. Run the fresh P9-76 owner with new fixtures and inspect no-post-terminal-call and
   teardown evidence.
5. Record provider/model compatibility limitations without manufacturing a receipt.

## Acceptance criteria

- All generic descriptor, manifest, facade, and controller regressions pass.
- P9-78/P9-79 remain green.
- P9-80 is unchanged.
- P9-76 is marked proven only if a valid current-run provider-backed receipt exists;
  otherwise it remains blocked with the exact observed limitation.

## Planned commit

`B0024-C5 — Validate agent facade repair and live classification`

## Completion evidence

- The final focused suite passed 45 tests across descriptor admission, manifest
  projection, facade help/failure schemas, Cline integration, host-context handling,
  and terminal-attempt control.
- `npm run typecheck -- --pretty false`, syntax checks, `git diff --check`, module-catalog,
  core-schema-extract, Phase 09 ledger, and audit-matrix coverage checks passed.
- Strict P8-10, P8-11, and P8-12 owners passed using a fresh disposable PostgreSQL
  fixture and explicit connection arguments. The fixture and generated state were absent
  after teardown.
- Fresh strict P9-78 and P9-79 owners passed all invariants and teardown/absence proofs
  using a separate disposable PostgreSQL fixture after the final C4 implementation.
- Fresh provider-backed P9-76 owner run `b0024-c5-live-1790706421-1917901` passed H1,
  H2, H3, B1, B2, and T1. It made three bounded proposal host calls, reached the
  terminal correction budget without a fourth validation/tool call, and verified fixture
  teardown. B3/B4 did not pass because the provider/model produced repeated
  `SDLC_TEST_CASE_PROPOSAL_KIND_INVALID` and
  `SDLC_TEST_CASE_PROPOSAL_PROVENANCE_INVALID` feedback. No passed receipt was written.
- After C6, fresh provider-backed owner run `b0024-c6-live-1790715945-2124679` passed
  H1/H2/H3/B1, reached one bounded context host call and two proposal host calls, then
  ended with `WORKFLOW_CLINE_SESSION_TIMEOUT`. B2/B3/B4 did not pass, no receipt was
  written, and teardown verified container/data/evidence absence. Safe event metadata
  recorded 57 events with zero redactions and zero serialization errors.
- P9-80 was not modified, executed, or promoted.

## Validation commands and status

```text
42 focused C6/Cline regression tests: PASS (26 C6 tests plus 16 existing adapter regressions)
npm run typecheck -- --pretty false: PASS
node --check scripts/test/phase9_test_planner_live_test.js: PASS
node --check modules/sdlc/src/agent-work/TestPlannerProposalAttemptController.mjs: PASS
npm run audit:phase8-agent-tools -- <fresh explicit DB args> --strict: PASS
npm run audit:phase8-attempt-manifest -- <fresh explicit DB args> --strict: PASS
npm run audit:phase8-cline-adapter -- --strict: PASS
npm run audit:phase9-p9-76-milestone-f-gate -- --strict: PASS
npm run check:audit-matrix-coverage: PASS
npm run check:module-catalog -- --strict: PASS
npm run check:core-schema-extracts -- --strict: PASS
npm run check:phase9-ledger-consistency -- --strict: PASS
fresh P9-78 strict owner: PASS
fresh P9-79 strict owner: PASS
fresh P9-76 strict live owner `b0024-c6-live-1790715945-2124679`: BLOCKED — `WORKFLOW_CLINE_SESSION_TIMEOUT`; no receipt; teardown verified
```

Status: `implemented-unproven` for the required provider-backed live outcome. The
category-level implementation and all provider-free/contract boundaries are complete;
the recovery owner is the configured provider/session compatibility path.
