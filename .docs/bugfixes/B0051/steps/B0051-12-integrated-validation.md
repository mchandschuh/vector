# B0051-12 — Integrated validation and closure

## Objective

Run the complete B0051 evidence matrix after the final command change, document limitations,
and close or explicitly block the bugfix without overstating lower-tier evidence.

## Required validation

- all focused SDLC aggregate, feature, review, finalization, context, readiness, plan, and
  reference unit tests;
- core mutation-plan and any exact-reference/preview tests;
- schema positive/negative examples and generated catalog/definition freshness;
- command routing, help, JSON output, command-file, exit/status, and fresh-process CLI audits;
- `npm run typecheck -- --pretty false`, `npm run build`, and `npm run lint`;
- relevant strict module/domain audits and `git diff --check`;
- fresh disposable PostgreSQL integration for bootstrap, feature create, review, finalize,
  and batch where implemented;
- replay, conflict, rollback, dry-run, forward/cyclic reference, exact-reference, authority,
  omission, redaction, and golden-plan assertions;
- final staged/unstaged diff, status, and dossier/bugfix consistency review.

PostgreSQL credentials are currently unavailable in the inherited B0050 environment. Until
explicit disposable credentials are provided, no persistence or fresh CLI integration claim
may be marked proven; the affected rows remain blocked or implemented-unproven with owner,
impact, recovery attempt, and next action recorded.

## Planned commit

`B0051-C12: Validate agentic aggregate command phase`