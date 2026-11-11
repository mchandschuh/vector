# Step P8-01 — Adopt Phase 08 decisions and closed terms

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-01`. This is a cross-cutting foundation for Workflow §§5–6, 13, 21–22, 35–36, 46–47, and 53–59.

Prerequisites: Phase 06 and Phase 07 row-specific evidence is available at its declared scope; read the Phase 08 [capability coverage register](../todo.md#capability-coverage-register) and [dependency chain](../todo.md#required-dependency-chain). No Phase 08 runtime row is a prerequisite because this step establishes their shared contract.

## Required reading

1. [`../todo.md`](../todo.md), especially P8-01 through P8-05, the capability coverage register, required invariants, and deferred scope.
2. [`../../06/contracts.md`](../../06/contracts.md), [`../../06/data-flows.md`](../../06/data-flows.md), and P6-03 through P6-10 evidence.
3. [`../../07/README.md`](../../07/README.md), [`../../07/todo.md`](../../07/todo.md), [`../../07/audit-matrix.md`](../../07/audit-matrix.md), and P7-05/P7-07/P7-13 prompts.
4. [`../../../../workflow/workflow_module_detailed_design.md`](../../../../workflow/workflow_module_detailed_design.md) §§5–6, 13, 21–22, 35–37, 46–47, 53–55, 58–59.
5. `src/core/workflow/contracts.ts`, `WorkflowLeaseService.ts`, `WorkflowReconciliationService.ts`, and `src/core/cli/ContextFactory.ts`.
6. `src/core/modules/domainModule.ts`, `NodeModuleLoader.ts`, `TrustedModuleRuntimeLoader.ts`, `moduleRegistry.ts`, and `src/core/cli/runtimeStartup.ts`.
7. `.docs/current-task/{todo,notes,review}.md` and the [process skill](../../../../../../.cline/skills/process/SKILL.md).

## Objective

Publish the closed vocabulary and ownership decisions that every later Phase 08 implementation consumes. Resolve ambiguity before adding storage or a worker: generic Workflow remains portable; SDLC owns role/language semantics; the runner owns external execution; an agent receives neither the operator CLI nor raw persistence authority.

The result is a decision/adoption artifact and contract document. It is not a profile registry, tool manifest, wait state, or worker.

## Required decisions

Record stable identifiers, validation, idempotency scope, error/recovery behavior, owner, non-owner, and availability rule for:

| Concern | Required decision |
| --- | --- |
| Exact identities | `profileId`, profile version/digest, role ID, capability ID, worker instance, grant digest, attempt/lease/session IDs, manifest digest, condition reference, source idempotency key, and exact domain record references. |
| Ownership | Workflow/core: generic coordination/matching/runner DTOs. SDLC: intake, role vocabulary, language/successor/package policy. Runner: model/tools/Git/processes/observations. Human/client: presentation and attributed answer submission. |
| Profiles/grants | Profile is immutable versioned policy metadata—not a secret/process. Worker advertises exact permitted versions/grants; target declares opaque requirements; generic matching never switches on SDLC names. |
| Agent tools | Declarative `agentToolDefinitions` are trusted module contributions, not `VdbCommandModule`s. Executor gets narrow attempt DTOs, never `VdbCommandContext`, transaction, repository, or credentials. Manifest is source/profile/context/attempt/session/expiry bound. |
| Queue/claim | Queue is a rebuildable readiness projection, never arbitrary `enqueue(task)`. Claim revalidates readiness and later requirements while retaining deterministic order, write-scope exclusion, token fencing, and idempotency. |
| Wait/resume | Generic durable wait releases worker allocation; SDLC owns question/answer meaning. Valid answer requests re-evaluation but never implies auto-dispatch. Phase 08 starts fresh sessions; no transcript checkpoint/continuation promise. |
| Evidence/security | Agent output is untrusted. Runner observations plus Phase 02 receipts remain distinct; independent review retains acceptance authority. Never persist secrets or give agents database environment. MCP/Cline transport is not authorization. |
| Availability | Missing, ambiguous, disabled, stale, expired, or incompatible provider/profile/worker/grant/tool/context/lease fails closed with stable bounded recovery guidance. |

## Numbered delivery steps

1. **Reconcile delivered versus absent seams.** State precisely what P6/P7 already prove—exact target/queue/lease/context/candidate primitives, clarification lifecycle/inbox, pure role proposals, isolated runner—and what remains unavailable. Do not describe P7's deterministic fixture or direct prototype as a durable worker.
2. **Publish closed contracts.** Add the chosen Phase 08 decision/contract artifacts. Specify DTO sketches, compatibility/versioning, correlation immutability, lifecycle states, idempotency, exact/digest requirements, and capability availability gates. Reuse public Workflow identities where possible; define additive/new DTOs where compatibility requires it.
3. **Write adoption registry.** Map each decision to P8 owner rows and explicit non-owners. Preserve deferrals: broad discovery, arbitrary enqueue/discovery, checkpoint/resume, callbacks/webhooks, remote transport/fleet, parent-child agents, and merge/push/deploy.
4. **Add static adoption audit.** Register an audit that rejects SDLC-specific core tables/branches, module DDL, CLI-as-agent-tool defaults, agent-held lease/database authority, profile secrets, arbitrary enqueue, agent answers, MCP/Cline-as-authorization, agent-claim acceptance, and any statement that this decision document makes runtime available.
5. **Validate and commit.** Run the focused audit, `npm run check:audit-manifest`, relevant static/schema checks, `npm run typecheck` if TypeScript contracts change, and `git diff --check`. Refresh the dossier, inspect staged/unstaged scope, and commit only P8-01 artifacts. **Proposed commit message:** `P8-01: Adopt durable agent workflow contracts`

## Implementation notes

- Keep five concepts separate: P8-03 profile declaration, P8-04 worker grant, P8-05 target requirement/matching, P8-10 tool descriptor, and P8-11 attempt manifest.
- Core persistence belongs only in append-only numbered migrations and `migrationInventory.ts`; a module installation/reload must require no DDL.
- Preserve P6 `executed-not-recorded`: unknown external effects are reconciled, not blindly repeated.

## Explicit non-goals

Do not add a migration, profile, worker registration, capability SQL query, target provider, runner API, module tool descriptor, Cline/MCP adapter, queue loop, wait, intake command, or live-model fixture. Do not modify the direct interactive Hello World prototype.

## Definition of done

`P8-01` is `proven` only when reviewed decision/adoption and closed-contract artifacts give P8-02 through P8-05 unambiguous ownership, stable rejection behavior, and explicit deferrals, and the registered static audit passes without claiming runtime availability.
