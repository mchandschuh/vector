# Step P7-09 — Focused design-explorer role

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P7-09`. Workflow mapping: bounded W9.
Prerequisite: `P7-07` proven.

## Required reading

1. `../../06/{domain-model,instructions-and-prompts,readiness-and-chunking}.md`
2. Phase 02 snapshot/privacy/evidence contracts
3. `../../../../workflow/workflow_module_detailed_design.md` §§25–30, 49, 56–57
4. `../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md`
   (commit-scoped design and exact coverage direction)

## Objective

Add one bounded inference-assisted role that proposes one cited design brief, execution
package sections, and explicit unanswered questions for one planned commit. It informs
policy/readiness finalization but cannot select required rules, answer questions, grant
dispatch eligibility, claim criterion/invariant coverage sufficiency, or declare
exploration complete.

## Numbered delivery steps

1. **Design:** Specify exact target/snapshot scope, bounded exploration descriptors,
   source citations, omissions/limitations, candidate patterns, question ownership,
   inference provenance/uncertainty, execution-package section boundaries, and redaction
   policy. Require exact requirement, product-scoped criterion, invariant, planned
   test-case/test-step, and validation-checkpoint mappings plus explicit uncovered or
   manual/compliance-required obligations.
2. **Implementation:** Add closed proposal request/result handling using runner-mediated
   read-only repository access or supplied observations; persist only attributed drafts
   through public façades.
3. **Tests/audit:** Prove exact citations/watermark, explicit omissions, question
   creation without answer authority, snapshot staleness, redaction, inference
   provenance, mapping preservation, and no hidden rule selection, coverage-sufficiency,
   or dispatch/readiness override.
4. **Commit:** Commit only explorer contract/implementation/evidence.
   **Proposed commit message:** `P7-09: Add focused design explorer role`

## Explicit non-goals

Do not add an agentic context compiler, unbounded research, or code-writing access.

## Definition of done

`P7-09` is `proven` with one bounded cited exploration proposal and explicit uncertainty.

## Completion evidence

Proven on 2026-09-16: the shared focused-role tests/typecheck,
`npm run audit:phase7-roles -- --strict`, and manifest validation passed citations,
questions, provenance, and non-authority checks.