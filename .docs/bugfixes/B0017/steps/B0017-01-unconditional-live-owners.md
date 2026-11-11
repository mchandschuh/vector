# B0017-01 — Make Phase 08 live owners unconditional

## Contract

The dedicated Phase 08 JavaScript and Python real-agent audit scripts are live owners, not
provider-free preflight scripts. Invoking either owner must always perform its declared live
and durable composition. Remove the command-line/marker prerequisite while preserving explicit
provider configuration validation and fail-closed behavior when credentials are absent.

## Affected artifacts

- `/home/michael/src/personal/vector/scripts/test/phase8_real_agent_javascript_test.js`
- `/home/michael/src/personal/vector/scripts/test/phase8_real_agent_python_test.js`
- `/home/michael/src/personal/vector/scripts/test/audit-manifest.json`
- `/home/michael/src/personal/vector/scripts/live_audit_runner.js`
- focused runner/owner tests and current-task evidence

## Evidence

Direct owner invocation with shared configuration, focused syntax/type checks, manifest checks,
and a fresh disposable live owner run. No provider-free result may be relabeled as live proof.