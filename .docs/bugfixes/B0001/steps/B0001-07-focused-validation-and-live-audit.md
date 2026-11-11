# B0001-07 — Validate the profile-to-Cline correction

## Objective

Run the complete focused, static, module, adapter, persistence, and explicit live audits
after the B0001 implementation is complete. Preserve evidence-tier distinctions and do
not promote P8-18 criteria from lower-tier checks.

## Dependencies

All previous B0001 steps must be implemented and locally reviewed:

- B0001-01 contract;
- B0001-02 persistence;
- B0001-03 SDLC profile migration;
- B0001-04 runtime settings;
- B0001-05 Cline configuration;
- B0001-06 P8-18 composition.

## Focused checks

Run the narrow tests first and repair failures before broader commands:

```bash
npm test -- \
  tests/unit/workflow/WorkflowProfileService.test.ts \
  tests/unit/runner/ClineAdapter.test.ts \
  modules/sdlc/tests/unit

npm run audit:phase8-cline-adapter -- --strict
```

Add the exact profile persistence integration command required by the chosen migration
strategy from B0001-02. Run it against a disposable PostgreSQL database when available.

## Repository gates

```bash
npm run typecheck
npm run lint
git diff --check
npm run check:audit-manifest
npm run check:audit-matrix-coverage
npm run check:module-catalog
npm run check:core-schema-extracts
```

Run relevant SDLC/module audits:

```bash
npm run audit:sdlc-module -- --strict
npm run test:modules
```

## Required fresh live audit

Run the P8-18 audit in a fresh disposable PostgreSQL/Git/container fixture with explicit
live mode:

```bash
P8_PHASE8_DURABLE_FIXTURE=1 \
npm run audit:phase8-real-agent-javascript -- \
  --run-live --run-durable
```

The audit must prove, rather than assume:

- the fresh exact profile declaration is available;
- profile agent settings are resolved before Cline startup;
- explicit provider/model/system prompt configuration reaches the SDK;
- the SDK passes startup without the prior `undefined.trim` failure;
- execution reaches `extraTools.execute` and adapter tool-attempt tracing;
- exactly one validated clarification is persisted;
- the human wait/inbox and lease retirement remain durable;
- subsequent successor/implementor/reviewer paths retain their existing authority and
  evidence boundaries;
- no provider is invoked in no-live/default/report/preflight/negative paths;
- teardown and absence checks pass.

The prior failure must remain explicitly referenced in the audit notes if it recurs:

```text
sdk.session.start before any tool call
toolCalls=0
toolCallAttempts=0
Cannot read properties of undefined (reading 'trim')
```

## Evidence rules

Record each result with:

- exact command;
- fresh date/container/fixture identity;
- pass/fail/blocked outcome;
- evidence tier (`unit`, `integration`, `CLI audit`, or manual inspection);
- affected B0001 criterion;
- sanitized log/evidence location;
- remaining limitations.

Do not mark real-agent or persistence criteria proven from unit tests, fake SDK tests,
report mode, or a prior audit run. Any final source/config/test change invalidates prior
evidence and requires rerunning affected checks.

## Non-goals

- Do not weaken assertions after a live failure.
- Do not simulate provider/tool/persistence behavior.
- Do not reuse a shared PostgreSQL fixture.
- Do not claim P8-18 downstream closure if clarification startup still fails.

## Intended commit

`B0001: Validate profile-driven Cline startup`
