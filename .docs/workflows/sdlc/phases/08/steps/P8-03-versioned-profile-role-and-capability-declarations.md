# Step P8-03 — Add generic versioned profile, role, and capability declarations

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-03`. Workflow mapping: §§5–6, 13, 46–47, 53–54.

Prerequisite: `P8-01` is proven. This row may proceed independently of P8-02 but must not add worker registration (P8-04), claim matching (P8-05), wait state (P8-06), SDLC role binding (P8-07), or agent tool definitions (P8-10).

## Required reading

1. [`../todo.md`](../todo.md) P8-03, role/profile/capability coverage entries, dependency chain, and required invariants; [P8-01](./P8-01-decisions-and-closed-terms.md).
2. [`../../../../workflow/workflow_module_detailed_design.md`](../../../../workflow/workflow_module_detailed_design.md) §§5–6, 13, 21–22, 46–47, 53–55, 58–59.
3. `src/core/workflow/contracts.ts`, `src/core/workflow/index.ts`, all existing Workflow repositories/services/errors, and `src/core/cli/ContextFactory.ts`.
4. `src/core/storage/postgres/migrationInventory.ts` and migrations `037_workflow_target_registration.sql` through `041_workflow_candidates.sql`.
5. `src/core/modules/{domainModule,moduleRegistry,NodeModuleLoader,TrustedModuleRuntimeLoader,moduleIdentity}.ts`, module runtime tests, and the workflow-target portability fixture.
6. P6-03/P6-06 prompts, `tests/unit/workflow/WorkflowTargetService.test.ts`, Phase 06 audit matrix, audit manifest, and PostgreSQL fixture procedure in the process skill.

## Objective

Add a portable, core-owned registry for immutable versioned execution profile declarations. It provides the generic identity that later rows use for worker grants, target requirements, claim matching, tool admission, session correlation, and audit reconstruction. It must not decide SDLC role meaning, launch a model, or give a profile executable authority.

A profile is **policy metadata**, not a mutable worker record, process, credential, session, shell permission, or agent tool implementation. SDLC role names such as `sdlc.clarification-author@1` are module-owned vocabulary delivered later; Workflow treats profile/role/capability IDs as opaque stable values.

## Required contract decisions

Specify and implement only generic declarations and read/query DTOs. At a minimum, a declaration must have:

- stable `profileId`, positive immutable declaration version, canonical descriptor digest, and status/lifecycle;
- an opaque `roleId`, sorted/de-duplicated opaque capability IDs, and the declared profile compatibility/version;
- non-secret model constraints, runner resource constraints, filesystem/network posture identifiers, output contract identifier, and instruction artifact identity/digest where applicable;
- module/provider provenance sufficient to determine who declared the vocabulary, without a core branch for SDLC;
- created/disabled/superseded timestamps/references or an equivalent append-only history; and
- canonical source-idempotency semantics: same key and canonical declaration returns `unchanged`; same key with a different digest is a conflict with no new durable declaration.

The generic contract must answer: “does exact profile version P exist, remain enabled, and declare capability C?” It must not answer: “may the agent write a file?” That later authority is the intersection of profile, worker grant, target requirement, attempt, tool manifest, runner policy, and host enforcement.

## Storage and API requirements

1. **Core-owned additive migration only.** Add the next append-only numbered migration and inventory entry. Never alter/reorder existing migrations. Use generic table names and columns; no `sdlc_*` table or module-private SQL. Enforce structural invariants with constraints/indexes where feasible, but preserve domain IDs as opaque strings.
2. **Immutable declarations.** Do not overwrite descriptor content in place. A changed descriptor creates a new version/declaration and retains predecessor history. Disable/supersede state must not mutate historical identity/digest. Decide explicitly whether profile IDs permit one active version or many active compatible versions; matching must be deterministic later.
3. **Repositories/services/facades.** Keep SQL repositories core-internal. Expose DTO-only generic façade(s) needed by later core/runner composition; modules never receive repository/transaction handles. Wire only the minimum safe dependency in `ContextFactory` if a public façade is required now; do not expose a broad operator/agent CLI.
4. **Module portability.** If declarations originate from a trusted module contribution, use verified module identity/source integrity from the existing loader/registry. Do not execute a descriptor supplied by a request. If initial declaration registration is operator/core driven, document how P8-07 module vocabulary can register it without granting module DDL.
5. **Failure closed.** Reject blank/noncanonical IDs, unsupported API/descriptor version, non-finite limits, duplicate capabilities, invalid digest, secret-like fields, duplicate identity with changed content, disabled/superseded profile selected as active, ambiguous profile resolution, provenance mismatch, and unverified/unavailable module source. Rejection must leave storage unchanged.

## Numbered delivery steps

1. **Design exact generic DTOs and persistence.** Add contract types/errors and a design note explaining immutable declaration identity, active/superseded/disabled selection, source idempotency, canonicalization, module provenance, and how later target requirements reference an exact declaration. Preserve backward compatibility for existing `WorkflowTarget`, queue, and attempt APIs; do not prematurely add a required field to persisted records without a migration/compatibility plan.
2. **Implement core persistence and service.** Add a domain-neutral migration, repository, service, and DTO-only façade. Use transactions/advisory locks or unique constraints appropriate to existing repository conventions. Ensure module loading itself remains read-only relative to schema migration: migrations run only through the existing explicit storage migration path.
3. **Add deterministic selection/read behavior.** Implement exact lookup and, only if needed, deterministic active-version lookup. Make ambiguity/unavailable/disabled outcomes explicit stable errors, not fallback selection. Keep selection semantics simple enough for P8-04 grants and P8-05 matching.
4. **Add focused tests.** Cover create, idempotent replay, conflicting replay, immutable successor/supersession, disable, exact and active lookup, canonical ordering of capabilities, invalid descriptor rejection/readback, no secret retention, and no mutation after rejection. Add migration replay/compatibility coverage against an empty database and a database at migration 041 state.
5. **Add strict portability/operator audit.** Register a dedicated Phase 08 audit proving real PostgreSQL declaration persistence/history, idempotency, disable/unavailability, rejection absence, and synthetic trusted non-SDLC module/profile portability. Prove no module-owned DDL and no SDLC-specific branch/table name. Generated fixture namespace/data must be removed and absent.
6. **Validate and commit.** Run focused core/module tests, migration inventory and schema checks, typecheck/lint where changed, audit-manifest/matrix checks, strict audit, and `git diff --check`. Record commands/results/limitations in the dossier before committing only P8-03 artifacts. **Proposed commit message:** `P8-03: Add versioned workflow profiles`

## Implementation notes

- The current `WorkflowTarget` has provider/version/exact record/repository scope but no execution-requirement field; P8-05 owns the additive target/claim evolution. Avoid constructing a parallel target type here.
- `workflow_target_registrations`, `workflow_queue`, and `workflow_attempts` currently store only generic exact target/scope and opaque `worker_instance`. Do not retrofit profile matching into P8-03.
- A descriptor digest must use canonical serialization. Do not use insertion-order-dependent caller JSON as a persistent identity.
- Non-secret model constraints mean identifiers/capability requirements, never API keys, headers, provider credentials, or a raw environment. The runner resolves secrets outside Vector records.

## Explicit non-goals

Do not register workers or grants, alter `claimNext`, create a role-tool manifest, expose a profile to an agent, implement SDLC profile vocabulary, start Cline, add a daemon, or create a module-private database table.

## Definition of done

`P8-03` is `proven` only when fresh strict PostgreSQL and synthetic-module portability evidence proves generic immutable profile/role/capability declaration history and fail-closed lookup behavior, with no worker, queue, tool, or model execution capability claimed.
