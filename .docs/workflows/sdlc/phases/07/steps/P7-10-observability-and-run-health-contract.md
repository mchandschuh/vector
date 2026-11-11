# Step P7-10 — Workflow observability and run-health contract

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P7-10`. Workflow mapping: cross-cutting.
Prerequisites: `P7-04`, `P7-05`, and the Phase 06 gate proven.

## Required reading

1. `../README.md` and `../../06/{README,data-flows,role-runners-cli}.md`
2. `../../../../workflow/workflow_module_detailed_design.md` §§51–56
3. `automation/README.md`, `automation/lib/orchestrator/role_telemetry.js`, and
   `automation/lib/orchestrator/summarizer_service.js`
4. `.docs/long-term-planning/phase5a_orchestrator_monitoring_observations_2026-09-12.md`
5. `../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md`
   (coverage-state and non-authority direction)

## Objective

Project sufficient safe deterministic state for real-time operator understanding and
containment, including read-only criterion/invariant coverage state, while treating
summarizer/monitor language as non-authoritative commentary.

## Numbered delivery steps

1. **Design:** Define event/status/trace schemas containing run, target, attempt, lease,
   worker, profile, context, correlation, heartbeat, budget, command outcome, validation,
   capture/ingestion, candidate sequence, repair feedback/budget, inference provenance,
   review facts, and exact requirement/criterion/invariant/test/checkpoint/evidence
   mappings plus coverage states. Separate liveness, command/validation outcomes, and
   policy-evaluated coverage/evidence sufficiency.
2. **Implementation:** Add secret-safe filtered JSONL/artifact metadata, atomic compact
   status projection, deterministic budget/stall/lease containment, and optional
   tools-disabled summarizer commentary. Project upstream coverage evaluation read-only;
   do not synthesize coverage from a generic passing command.
3. **Tests/audit:** Inject secrets, stale status, failed command, budget exceedance,
   runner crash, misleading summary, repeated failure signals, and coverage gaps/stale/
   insufficient/manual-required mappings. Prove no secret leak, no summary-driven state
   change, no false coverage promotion, and deterministic containment/status accuracy.
4. **Commit:** Commit observability surfaces and focused audit evidence together.
   **Proposed commit message:** `P7-10: Add observability and run-health contract`

## Explicit non-goals

Do not make inferred health/model scores authoritative, auto-switch models, or retain
unbounded raw prompts/tool output.

## Definition of done

`P7-10` is `proven` with reconstructable safe facts and clearly bounded commentary.

## Completion evidence

Proven on 2026-09-16: focused run-health tests/typecheck,
`npm run audit:phase7-run-health -- --strict`, and manifest validation passed secret
redaction, crash/budget containment, coverage disclosure, and summarizer non-authority.