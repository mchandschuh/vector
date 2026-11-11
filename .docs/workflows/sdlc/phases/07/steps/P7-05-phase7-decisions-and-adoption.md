# Step P7-05 — Adopt Phase 07 review, readying, and observability decisions

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P7-05`. Workflow mapping: W7 and bounded
W9/W10. Prerequisites: Phase 06 gate and `P7-01` through `P7-04` proven.

## Required reading

1. `../README.md` and `../todo.md`
2. `../../06/{README,todo,data-flows,role-runners-cli}.md`
3. `../../../../workflow/workflow_module_detailed_design.md` §§12, 33–37, 53–57
4. `../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md`
   (upstream input eligibility and audit-traceability direction)
5. Automation monitoring/decomposition lessons in `.docs/long-term-planning/`

## Objective

Adopt independent-review, technical-retry versus semantic-revision, focused
inference-assisted role, policy-selected human escalation, finalized execution-package,
deterministic observability, non-authoritative summarizer, upstream eligible-work, and
criterion/invariant/test-traceability preservation decisions.

## Numbered delivery steps

1. **Design:** Reconcile Phase 06 evidence with W7/W9/W10 and the upstream
   product-discovery direction. Adopt that Phase 07 consumes requirements-ready,
   architecture-ready, test-strategy-linked work; retain unresolved broader product lifecycle, concurrency, scoring, escalation, and
   transport decisions explicitly while consuming the proven U1–U4 contracts.
2. **Implementation:** Add decision/adoption registry mapping ownership to Workflow,
   SDLC, runner, Phase 02, upstream discovery/coverage, human authority, or
   commentary-only monitor.
3. **Tests/audit:** Add adoption audit rejecting self-review, auto-approval, broad role
   authority, universal-human-approval, inference-as-authority, raw-product-intent
   decomposition, criterion-ID allocation by Phase 07, unmapped-test acceptance,
   summarizer closure, or model-score authority claims.
4. **Commit:** Commit only decision/adoption/audit artifacts after focused evidence.
   **Proposed commit message:** `P7-05: Adopt Phase 07 decisions`

## Explicit non-goals

Do not add review state, inbox, roles, telemetry, or automated execution changes.

## Definition of done

`P7-05` is `proven` with explicit decisions and retained operational questions.

## Completion evidence

Proven on 2026-09-16: the decision registry unit test, typecheck,
`npm run audit:phase7-decisions -- --strict`, and audit-manifest validation passed.