# Step P7-06 — Independent review and revision state machine

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P7-06`. Workflow mapping: W7.
Prerequisite: `P7-05` proven; U1–U4 are supplied by `P7-01` through `P7-04`.

## Required reading

1. `../README.md`, `../../06/data-flows.md`, and Phase 02 review/evidence contracts
2. `../../../../workflow/workflow_module_detailed_design.md` §§11–12, 32, 37, 51

## Objective

Add independent review after candidate completion and distinguish accepted work,
revision-required work, and technical terminal/retry outcomes using exact required
criterion/invariant/test/evidence inputs.

## Numbered delivery steps

1. **Design:** Specify reviewer identity/profile separation, candidate input set,
   review findings/disposition, policy override authority, revision budget, and state
    transitions without allowing an implementor to review/accept itself. Define how the
    review records the exact coverage/evidence inputs it evaluates while leaving
    criterion-level coverage evaluation to its upstream owner.
2. **Implementation:** Add generic Workflow candidate/revision state plus SDLC
   review-policy interpretation, exact criterion/invariant/test/evidence input links,
   and Phase 02 review-ingestion links.
3. **Tests/audit:** Prove self-review rejection, independent candidate review, accept
   and revision-required transitions, technical retry separation, stale/unmapped/
   insufficient/manual-required coverage non-acceptance, and stale evidence rejection
   with PostgreSQL integration.
4. **Commit:** Commit focused state/policy/evidence changes together.
   **Proposed commit message:** `P7-06: Add independent review state machine`

## Explicit non-goals

Do not add autonomous decomposer/explorer roles or automatic model escalation.

## Definition of done

`P7-06` is `proven` with evidence-backed independent review and revision semantics.

## Completion evidence

Proven on 2026-09-16: focused review tests/typecheck,
`npm run audit:phase7-review -- --strict`, and audit-manifest validation passed
independent acceptance, self-review rejection, technical retry, and revision states.