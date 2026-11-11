# B0007-12 — Handle Python live/durable composition prerequisites

## Contract

Define the B0007 work required for the P8-19 Python real-agent audit when it is run in
the default provider-free aggregate mode. The audit must retain its explicit opt-in
requirements for live execution, durable fixture composition, and provider settings.
When those prerequisites are absent, it must report stable blocked/not-proven results,
avoid starting a partial durable fixture, and preserve strict non-zero status.

The eventual live-mode validation must require all documented opt-ins and prove the
durable Python subprocess, Workflow/SDLC composition, independent review, and Git/
database teardown. It must not accept JavaScript evidence as Python evidence or infer
live success from preflight checks.

## Confirmed failure and evidence

The latest `/home/michael/src/personal/vector/audit.log` records at lines 27731–27746:

```text
P8-19 real-agent Python audit mode=preflight
PASS H1: validate exact Python package contract and explicit provider configuration shape
FAIL H2: require explicit live and durable composition opt-in (P8_LIVE_OPT_IN_REQUIRED)
PASS H3: require explicit verbose diagnostic mode only when requested
BLOCKED B1: Python durable live composition prerequisites are not satisfied.
BLOCKED T1: prove Python durable subprocess and isolated Git teardown
NOT PROVEN PYTHON_DURABLE_REAL_AGENT [H1, H2, H3, B1, T1]
NOT PROVEN PYTHON_SUCCESSOR_EXECUTION_REVIEW [B1]
NOT PROVEN PYTHON_LIVE_TEARDOWN [T1]
```

The owning implementation is
`/home/michael/src/personal/vector/scripts/test/phase8_real_agent_python_test.js`.
Its H2 gate requires `--run-live`, `--run-durable`, marker
`P8_PHASE8_DURABLE_FIXTURE=1`, and explicit `P8_CLINE_PROVIDER`,
`P8_CLINE_MODEL`, and `P8_CLINE_API_KEY` settings. The aggregate runner intentionally
does not provide those live settings.

## Affected resources

- `/home/michael/src/personal/vector/scripts/test/phase8_real_agent_python_test.js`;
- `/home/michael/src/personal/vector/scripts/test/phase8_real_agent_javascript_test.js`,
  which is used for the durable Python composition after the H2 gate;
- `/home/michael/src/personal/vector/scripts/test/phase8_real_agent_python_preflight_test.js`;
- `/home/michael/src/personal/vector/scripts/test/audit-manifest.json`;
- `/home/michael/src/personal/vector/scripts/audit_log_all.sh` provider-free environment
  boundary;
- B0007-08 aggregate classification and B0007-11 live-evidence policy.

## Evidence and validation

- Run the default strict Python audit and confirm H1/H3 pass while H2 produces the
  stable `P8_LIVE_OPT_IN_REQUIRED` failure and B1/T1 are classified as blocked.
- Verify no durable child process or provider request starts after H2 fails.
- Run the Python preflight helper and confirm its contract checks remain passing.
- In an explicitly authorized live-mode fixture, require all opt-ins/settings and prove
  C2/C3/C4/C5 composition, bounded diagnostics, independent review, and teardown.
- Confirm configured credentials, prompts, transcripts, and provider responses are not
  written to aggregate evidence.
- Confirm strict aggregate status distinguishes this provider prerequisite from the
  independent JavaScript loader defect and preserves cleanup.

## Dependencies and non-goals

B0007-01 supplies the provider-free runner; B0007-08 supplies the latest failure
classification; B0007-11 defines the shared live-evidence policy. B0007-10 is required
before interpreting the shared JavaScript durable composition in a successful live
run.

Do not remove H2, auto-enable live credentials, treat the preflight helper as proof of
the durable Python path, or claim Python teardown evidence when B1 never started.

## Proposed commit

`B0007-12: Define Python live composition prerequisites`

## Status

Implemented and proven for the provider-free prerequisite boundary. The direct strict
audit reports `P8_LIVE_OPT_IN_REQUIRED`, blocks B1/T1, and does not start the durable
child path. The Python preflight helper passes. No provider-backed live evidence is
claimed; authorized live execution remains an owner-supplied prerequisite.