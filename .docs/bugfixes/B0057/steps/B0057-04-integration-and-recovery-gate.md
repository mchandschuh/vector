# B0057-04 — Prove ILlmProvider worker integration and recovery

## Objective

Run the complete B0057 integration/recovery gate and repair only defects introduced by the
ILlmProvider execution path.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0057/.cline-iterate/prompt.md`
- All preceding B0057 step files and their completion records.
- B0053 worker/control/recovery evidence and the current B0056 prerequisite status.

## Design

Use a fresh disposable PostgreSQL database with explicit connection arguments. Separate
provider-injected evidence from live-provider evidence. Live provider calls require explicit
operator authorization and must use bounded prompts, no credentials in artifacts, and teardown
of all generated records.

## Implement

- Repair only B0057 regressions discovered by the gate.
- Update the B0057 dossier and affected step completion records with exact evidence.
- Do not begin B0058/B0059, habits work, or unrelated B0056 remediation from this step.

## Test

- Full affected unit/module suite.
- Typecheck, lint, build, and worker-image/build validation.
- Fresh PostgreSQL worker claim/context/provider-result/materialization path with injected
  provider.
- Lease-expiry/replacement-worker/retry/idempotency/teardown evidence.
- Live-provider evidence only when authorized; record only bounded receipt metadata.
- Secret, prompt, raw-response, and conflict-marker review.

## Review

- Every B0057 requirement is either proven at the correct tier or has a named blocker/owner.
- Existing Cline compatibility is explicit and tested.
- No habits implementation or YAML readiness/namespace work is hidden in this gate.

## Commit

`B0057-C05: Prove ILlmProvider worker integration and recovery`

## Completion record

Record exact commands, database/image identifiers without secrets, outcomes, evidence tiers,
limitations, and the commit hash. The README status may become
`COMPLETED_EVIDENCE_DOCUMENTED` only after all required evidence is actually recorded.
