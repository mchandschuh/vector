# B0003-02 — Route SDK callers and validate per-call coverage

## Contract

- Replace direct Vector-owned JavaScript `ClineCore.create()` calls with the B0003 wrapper.
- Cover the P8-18 live fixture and automation reviewer/planner/implementor/decomposer/
  summarizer/Hello World paths.
- Validate the wrapper through focused tests, existing automation tests, lint, and the
  relevant P8-18 fake-SDK audit.

## Non-goals

- No provider simulation or live-success claim.
- No raw-event or transcript logging.
- No change to the TypeScript workflow authority contract beyond the existing injected
  SDK session boundary.

## Evidence gate

- Search shows no remaining direct Vector-owned JavaScript `ClineCore.create()` call in
  the covered paths.
- Focused wrapper/automation tests pass; P8-18 fake-SDK audit remains green.

## Status

Implemented. All direct Vector-owned JavaScript `ClineCore.create()` callers are routed
through the wrapper; the only remaining direct construction is inside the wrapper.
Focused wrapper tests, adapter tests, strict fake-SDK audit, automation tests, syntax
checks, lint, and `git diff --check` pass. Typecheck remains blocked by the baseline
missing workflow-runner exports documented in the current task ledger.