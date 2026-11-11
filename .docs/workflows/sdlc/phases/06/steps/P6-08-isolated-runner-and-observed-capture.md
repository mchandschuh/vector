# Step P6-08 — Isolated runner and observed capture

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P6-08`. Workflow mapping: W6.
Prerequisites: `P6-06`, `P6-07` proven.

## Required reading

1. `../role-runners-cli.md` and `../data-flows.md`
2. `../../../../workflow/workflow_module_detailed_design.md` §§42–47, 53–56
3. `automation/README.md` and Phase 5A monitoring observations
4. Phase 02 snapshot/run command contracts

## Objective

Implement one external runner profile that executes a leased planned commit through
append-only candidate commits in an isolated workspace, mediates agent tools, and
independently captures actual outcomes.

## Numbered delivery steps

1. **Design:** Fix worktree/container isolation, clean/base-revision admission,
   runner/agent credentials, lease-scoped result capability, candidate-commit history,
   allowed tool/command categories, secret-safe gateway, resource budgets, cancellation,
   event/status schema, and capture boundaries.
2. **Implementation:** Add runner protocol adapter and one implementor integration.
   The agent reports only to the host and receives assigned workspace/tools; the host
   captures pre/post Git, candidate OIDs, and declared command start/end/exit/timeout
   facts.
3. **Tests/audit:** Use an isolated real-Git fixture and injected failures to prove
   scope containment, no agent database credentials, lease-scoped result authority,
   append-only candidate history, event/status redaction, explicit budget containment,
   actual command-outcome capture, and verified terminal status.
4. **Commit:** Commit runner/capture code and its focused integration/audit evidence.

## Explicit non-goals

Do not accept work, self-certify tests, merge/push, or support concurrent writers/fleet
transport.

## Definition of done

`P6-08` is `proven` with a runner-mediated implementor and independently captured facts.