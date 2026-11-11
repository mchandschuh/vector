# B0015-03 — Align the runner, helper, tests, and operational documentation

## Scope

Remove legacy live environment names from the aggregate allowlist, make the source-only
helper export only the shared variables, and update the process/Phase 08/Phase 09/
automation documentation to describe the same contract.

## Required behavior

- The manifest declares only `CLINE_PROVIDER` and `CLINE_API_KEY` as inherited live names.
- The aggregate runner strips shared live names in provider-free mode and forwards them
  only to selected live owners in explicit mode.
- Unsafe legacy names are rejected by metadata validation or remain absent from child
  environments; they never influence live execution.
- `scripts/configure_cline_env.sh` is source-only, exports only shared names, and uses a
  generic secret-store label without placing the value in tracked files.
- Tests and runbooks show owner-local model constants rather than model environment
  variables. No documentation includes a credential value.

## Affected artifacts

- `scripts/live_audit_runner.js` and its focused test;
- `scripts/test/audit-manifest.json`;
- `scripts/configure_cline_env.sh`;
- `.cline/skills/process/SKILL.md`;
- Phase 08 P8-18 documentation;
- Phase 09 execution protocol and affected automation documentation;
- current-task dossier and B0015 status.

## Validation

```bash
node scripts/live_audit_runner_test.js
node scripts/audit_runner_mode_test.js --strict
npm run check:audit-manifest
npm run check:audit-matrix-coverage
npm run check:phase9-step-protocol
bash -n scripts/configure_cline_env.sh
node scripts/test_all.js --check
git diff --check
```

Evidence tier: focused CLI/contract, manifest, documentation review, and static syntax.
The provider-free aggregate must remain provider-free. The explicit aggregate is rerun
only when authorized shared configuration and bounded-run approval are available.

## Planned commit

`B0015-03: Align live audit environment documentation`

## Dependencies

B0015-01 and B0015-02. Any live aggregate evidence collected before this step is stale
and must not be used for P9-54.

## Implementation status

Implemented in `55c4659`. The focused runner, mode-selection, manifest,
matrix, Phase 09 protocol, syntax, shell, resolver, and diff checks passed. The fresh
provider-free aggregate completed with `147 total; 144 passed; 0 failed; 3 blocked; exit
1`, with only the expected P8 live-prerequisite/final-gate blocks and verified teardown.
Authorized live-provider evidence remains unavailable and is not claimed.