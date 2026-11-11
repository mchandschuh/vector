# Step P8-04 — Add worker registration and capability grants

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-04`. Workflow mapping: §§21–22, 46–47, 53–54.

Prerequisite: `P8-03` is proven. P8-04 consumes exact enabled profile declarations but does not select work (P8-05), issue a live agent session, or implement remote worker transport.

## Required reading

1. [`../todo.md`](../todo.md) P8-03 through P8-05, worker/grant coverage entries, required invariants, and dependency chain.
2. [P8-03](./P8-03-versioned-profile-role-and-capability-declarations.md) and its actual final contract/migration/evidence.
3. [`../../../../workflow/workflow_module_detailed_design.md`](../../../../workflow/workflow_module_detailed_design.md) §§21–24, 46–47, 53–55, 58–59.
4. `src/core/workflow/contracts.ts`, `WorkflowLeaseService.ts`, `PostgresWorkflowAttemptRepository.ts`, `WorkflowTargetService.ts`, and `ContextFactory.ts`.
5. `src/core/storage/postgres/sql/039_workflow_attempt_leases.sql`, existing attempt integration tests, `scripts/test/phase6_workflow_lease_test.js`, and worker helper fixtures.
6. Existing module identity/runtime files and P8-03's generic profile façade. Read the process skill's dedicated PostgreSQL fixture/cleanup requirements.

## Objective

Add a durable, generic registration/renewal protocol through which an external runner proves only that a worker instance is currently eligible to advertise exact, enabled profile versions and capability grants. This is prerequisite admission data for P8-05; it is not a lease and must not claim, reserve, queue, execute, or authorize a target by itself.

The registry records safe operational identity and liveness for audit/recovery. It does not store endpoint URLs, tokens, model API keys, agent prompts, Cline transcripts, raw host environment, or arbitrary runner metadata.

## Required contract and lifecycle

Define DTOs and persistent state for at least:

- `workerInstance`: stable non-empty identity controlled by runner deployment/host policy;
- registration source idempotency key and capability-grant digest;
- one or more exact P8-03 profile declaration references/versions advertised by this worker;
- ordered, de-duplicated opaque capability IDs or grants, constrained to capabilities declared by the referenced profiles;
- registered/renewed/last-seen/expiry timestamps and a bounded safe metadata envelope such as runner software/version/host class—not network credentials or endpoint;
- active, expired, disabled/revoked, and replaced registration semantics; and
- public runner-facing registration/renewal/query receipt/error DTOs that are usable later by P8-09 without exposing repositories, transactions, or generic operator CLI commands to agents.

Choose and document one deterministic identity policy. For example, an active `workerInstance` registration may be replaced only by a same-owner/profile/grant-compatible idempotent renewal; a changed grant gets a new registration generation/digest. Do not permit two ambiguous active grants for the same worker identity.

A registration must become unusable after expiry, profile disable/supersession, grant/profile mismatch, explicit revocation, or module/profile source unavailability. It must not revive automatically merely because an old worker sends a heartbeat after expiry unless the documented renewal rule explicitly creates/validates a new active registration.

## Numbered delivery steps

1. **Design admission versus lease.** Add contract types/errors and document distinction between worker registration (`P8-04`) and a claim/lease (`P6-06`, P8-05). A registered worker has no target authority; a lease remains the sole attempt-scoped authority. Define expiry clock source, renewal interval/maximum duration, idempotency, replacement/revocation, profile validation, and recovery semantics.
2. **Add core-owned persistence.** Add the next append-only generic migration/inventory entry, repository, and service. Use generic worker/grant names; do not place this state in SDLC records or a module table. Add constraints/indexes for one deterministic active registration per worker and efficient active/expired lookup. Ensure existing queue/lease tables and P6 fixtures remain compatible.
3. **Expose narrow runner DTO façade.** Wire the generic service only through an explicit public façade intended for runner composition, not an agent-facing command surface. Validate exact profile declarations against P8-03's enabled/versioned registry, canonicalize grants, calculate/store digest, and return safe receipts. Do not expose raw database/session configuration.
4. **Focused tests.** Prove initial registration, identical replay, safe renewal, last-seen update, expiry, re-registration after expiry per policy, replacement/revocation, profile disabled after registration, profile/capability mismatch, duplicate/ambiguous active registration rejection, and rejection readback/non-persistence. Test a restarted process reading durable active/expired state.
5. **Strict PostgreSQL audit.** Add/register a Phase 08 audit using generated worker/profile/namespace identities. Prove durable restart, idempotency, expiry/revocation, source/profile integrity validation, no secret or endpoint disclosure, no claim/queue/attempt side effect, rejection absence, teardown, and absence. Include a concurrent registration conflict case if registration uses shared worker identity.
6. **Validate and commit.** Run focused tests, migration/typecheck/lint/schema/module checks as applicable, audit-manifest/matrix checks, strict audit, and `git diff --check`; update dossier evidence and make one scoped commit. **Proposed commit message:** `P8-04: Register workflow worker capabilities`

## Implementation notes

- Do not modify `WorkflowClaimRequest` or the `FOR UPDATE SKIP LOCKED` claim selection in this row. P8-05 consumes active grants and binds selected grant/profile digest to an attempt.
- Existing `WorkflowLeaseCapability.workerInstance` is an opaque lease holder. Preserve it; later extend attempt provenance additively rather than trusting registration state in place of token fencing.
- Profile declarations may name capabilities, but P8-04 validates an advertised grant; it does not grant capabilities by arbitrary caller string or inherit every profile capability without a declared rule.
- Use database/server clock semantics consistently with lease expiry tests. Avoid client clock trust as the sole expiry source.

## Explicit non-goals

Do not claim a queue entry, change deterministic queue ordering, create an attempt/lease from registration, compile context, create tool manifests, start agents, add HTTP/gRPC callbacks, or persist execution observations.

## Definition of done

`P8-04` is `proven` only when strict PostgreSQL evidence shows an external worker can durably and safely register/renew exact allowed profile capability grants, while expired/disabled/mismatched/ambiguous registrations fail closed and no registration grants target execution authority.
