# Step P6-07 — Finalized execution-package handoff compilation

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P6-07`. Workflow mapping: W5.
Prerequisites: `P6-04`, `P6-06` proven.

## Required reading

1. `../instructions-and-prompts.md`, `../data-flows.md`, and `role-runners-cli.md`
2. `../../../../workflow/workflow_module_detailed_design.md` §§25–31
3. Phase 02 privacy/retention and snapshot contracts

## Objective

Validate and hand off one exact finalized execution package for a leased target as an
immutable, bounded, redacted context bundle. Planning-time synthesis may have used
attributed inference; this final compiler does not call an LLM or re-synthesize intent.

## Numbered delivery steps

1. **Design:** Specify finalized package/inference provenance, exact input resolution,
   canonical section order, selection watermark, compiler version, attempt controls,
   budgets, omission/redaction reasons, transient render retention, required-overflow
   blocks, staleness, and lease/context race handling.
2. **Implementation:** Add domain-neutral context-bundle lifecycle plus SDLC selection
   policy through public provider contracts. Redact before rendering/persisting.
3. **Tests/audit:** Prove deterministic repeated compilation, exact digest/provenance,
   stale detection, required conflict/budget blocks, secret-redaction containment,
   preserved attributed inference, and no model invocation or hidden semantic authority.
4. **Commit:** Commit compiler/context changes and secret-safe operator evidence.

## Explicit non-goals

Do not add an agent prompt compiler, semantic enrichment, or external execution.

## Definition of done

`P6-07` is `proven` with reproducible context bundles safe to hand to a leased runner.