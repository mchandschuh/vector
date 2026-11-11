# B0015 — Unify live audit credentials and hardcode owner models
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Replace the P8/P9-specific and provider-specific live environment-variable contract
with one small shared contract:

- `CLINE_PROVIDER` supplies the approved provider identity;
- `CLINE_API_KEY` supplies the approved live credential;
- each live audit script declares its own checked-in model constant.

The aggregate runner must pass only the shared live credential names declared by this
contract. The default aggregate remains provider-free, explicit live mode remains
opt-in, and missing shared configuration remains a truthful blocked/non-pass result.

## Observed defect

The current live contract has grown multiple overlapping configuration paths. The SDK
loader prefers `P8_CLINE_PROVIDER`, `P8_CLINE_MODEL`, and `P8_CLINE_API_KEY`; the P9
requirement-author owner separately checks `P9_REQUIREMENT_AUTHOR_*`; the manifest also
allows `CLINE_MODEL`, provider IDs, and provider-specific API keys. The convenience
script exports both P8-specific and generic variables. This makes owner isolation and
the actual credential contract difficult to inspect and allows legacy names to influence
new live runs.

The owner model is not a secret and does not need to be operator configuration. The
current profile model can therefore be declared directly in the three live audit
scripts instead of adding manifest model metadata or another resolver layer.

## Required outcome

1. `automation/lib/sdk_loader.js` exposes a shared provider/key resolver for live
   execution. It reads `CLINE_PROVIDER` and `CLINE_API_KEY`, ignores legacy role-specific
   and provider-specific live names, and never treats a persisted profile as explicit
   live configuration.
2. The P8 JavaScript, P8 Python, and P9 requirement-author live owners each use a
   checked-in model constant and the shared provider/key resolver. No live owner reads
   `P8_CLINE_MODEL`, `P9_REQUIREMENT_AUTHOR_MODEL`, or `CLINE_MODEL` for its live model.
3. `scripts/configure_cline_env.sh` exports only `CLINE_PROVIDER` and `CLINE_API_KEY`.
   It remains source-only convenience setup and never prints or persists the key in the
   repository.
4. The live manifest and runner allow/pass only `CLINE_PROVIDER` and `CLINE_API_KEY`.
   Legacy P8/P9 names, `CLINE_MODEL`, provider-specific keys, and provider-ID aliases are
   stripped or rejected rather than forwarded to a child owner.
5. Provider-free audits, explicit live opt-in, current-run receipts, owner isolation,
   bounded teardown, P9-54 blocking, and unopened P9-55 behavior remain unchanged.
6. The process skill, Phase 08/09 live runbooks, and automation documentation describe
   the same simple contract without putting any credential or secret value in tracked
   files.

## Scope

- shared live provider/key resolver and focused resolver tests;
- three owner-local model constants and explicit-live validation;
- live manifest/runner environment allowlist;
- source-only environment helper;
- affected live-audit tests, skills, runbooks, and automation documentation.

## Non-goals and boundaries

- Do not implement the missing bounded P9 requirement-author session; that remains the
  earliest owner for the existing `P9_REQUIREMENT_AUTHOR_LIVE_SESSION_NOT_IMPLEMENTED`
  blocker.
- Do not open or implement P9-55, promote P9-54, or fabricate live receipts.
- Do not add `liveModel` manifest metadata, a provider-specific secret resolver, or a
  second configuration abstraction.
- Do not make provider-free mode contact a provider or allow persisted Cline profiles to
  satisfy explicit live evidence.
- Do not change AgentWork authority, audit scope, fixture isolation, receipt schema, or
  teardown ownership.
- Do not record API keys, raw prompts, transcripts, unrestricted provider output, or
  credential values in source, manifests, tests, logs, receipts, or documentation.

## Dependencies and safety constraints

- B0014 is the implementation/evidence baseline. Its fresh live evidence remains
  unavailable; this bugfix changes the configuration contract and invalidates affected
  live preflight/aggregate evidence until rerun.
- Use only the repository's disposable PostgreSQL image and unique fixture names/paths
  for any live or database-backed audit attempt.
- Provider execution requires explicit operator authorization, approved shared variables,
  a bounded timeout/cost/tool budget, and current-run receipt/teardown verification.
- The model constants are public non-secret metadata. Provider and API key values remain
  ephemeral process state and must never be printed or committed.

## Validation contract

Focused provider-free/static validation must include:

```bash
node automation/test/sdk_loader_test.js
node scripts/live_audit_runner_test.js
node scripts/audit_runner_mode_test.js --strict
npm run check:audit-manifest
npm run check:audit-matrix-coverage
npm run check:phase9-step-protocol
node --check scripts/test/phase8_real_agent_javascript_test.js
node --check scripts/test/phase8_real_agent_python_test.js
node --check scripts/test/phase9_requirement_author_live_test.js
bash -n scripts/configure_cline_env.sh
git diff --check
```

The required static result proves that only shared credential names cross the aggregate
boundary, all three owners use their local model constants, and legacy names cannot
satisfy explicit live configuration. It does not prove a provider session.

Authorized live validation, only if the shared configuration and bounded-run approval
are available, is:

```bash
npm run audit:phase8-real-agent-javascript -- --run-live --run-durable --strict
npm run audit:phase8-real-agent-python -- --run-live --run-durable --strict
npm run audit:phase9-requirement-author-live -- --allow-live-agents --strict
npm run audit:log-all --allow-live-agents --strict
```

Live success still requires genuine provider-backed sessions, fresh owner receipts,
verified teardown, zero aggregate failures/blocks, and the existing P9-54 gate. Missing
authorization or the unimplemented P9 bounded session remains blocked.

## Numbered steps

1. [Define and implement the shared live credential resolver](steps/B0015-01-shared-live-credential-resolver.md).
2. [Move live owners to checked-in model constants](steps/B0015-02-owner-model-constants.md).
3. [Align the runner, helper, tests, and operational documentation](steps/B0015-03-runner-helper-and-documentation.md).

## Current status

B0015 is `IMPLEMENTATION_COMPLETED`. The shared resolver, owner-local model constants,
runner allowlist, source-only helper, manifest, focused tests, skills, runbooks, and
automation documentation are implemented. Static validation and the fresh provider-free
aggregate passed at their required tiers. Genuine live-provider evidence remains blocked
by unavailable authorized configuration and the pre-existing missing P9 bounded session;
no provider execution occurred during this bugfix.