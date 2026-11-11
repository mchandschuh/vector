# Step P6-03 — Workflow target and SDLC planned-commit provider

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P6-03`. Workflow mapping: W1.
Prerequisites: `P6-01`, `P6-02` proven.

## Required reading

1. `../domain-model.md` and `../readiness-and-chunking.md`
2. `../../../../workflow/workflow_module_detailed_design.md` §§5–8, 16–18, 57
3. `../../02/interfaces.md` and existing module contracts under `src/core/contracts/`

## Objective

Implement a generic workflow-addressable target/provider interface and the first SDLC
planned-commit/design-brief/policy artifacts with exact input, completion, and finalized
execution-package references.

## Numbered delivery steps

1. **Design:** Specify target identity/version, provider registration, supported
   capability/version behavior, exact repository/base snapshot, finalized package and
   inference provenance, policy-selected approval mode, and successor rules.
2. **Implementation:** Add generic domain-neutral interfaces and persistence required
   for target registration; add SDLC schemas/relationships/commands through generic
   façades only.
3. **Tests/audit:** Add core/module units and PostgreSQL integration proving exact
   references, provider portability, successor history, rejection non-persistence, and
   no module-owned DDL.
4. **Commit:** Commit the focused generic seam and SDLC provider together only if their
   integration evidence passes.

## Explicit non-goals

Do not evaluate readiness, form a queue, issue leases, compile context, or run agents.

## Definition of done

`P6-03` is `proven` with one exact SDLC planned commit addressable through generic
Workflow without SDLC-specific control-plane persistence.