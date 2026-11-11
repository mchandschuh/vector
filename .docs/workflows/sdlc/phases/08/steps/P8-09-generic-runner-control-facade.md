# Step P8-09 — Publish the generic worker control façade

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-09`. Workflow mapping: §§21–24, 46–47, and 53–55.

Prerequisites: P8-04 and P8-05 are proven; P8-08 is proven for bounded reconciliation control; P8-06
is proven for wait state. This row composes already-proven core primitives into a narrow runner-facing
library/API boundary. It must not start a runner loop (P8-11), expose tools to an agent (P8-10/P8-12),
or add remote transport.

## Required reading

1. [`../todo.md`](../todo.md) P8-09 and dependency chain; P8-03 through P8-08 final contracts,
   especially profile/worker grant, matching, wait, and reconciliation receipts/errors.
2. [`../../06/contracts.md`](../../06/contracts.md), [`../../06/data-flows.md`](../../06/data-flows.md),
   `../../06/role-runners-cli.md`, and P6-06 through P6-09 evidence.
3. [`../../../../workflow/workflow_module_detailed_design.md`](../../../../workflow/workflow_module_detailed_design.md)
   §§20–24, 27–28, 35–37, 46–47, 53–55, and 58–59.
4. `src/core/workflow/contracts.ts`, all Workflow service/repository classes, errors/index exports,
   `src/core/contracts/VdbCommandContext.ts`, and `src/core/cli/ContextFactory.ts`.
5. Existing runner ingestion bridge and isolated runner only to preserve the host/agent boundary:
   `modules/sdlc/src/{RunnerIngestionCoordinator,IsolatedRunner}.ts`.
6. Existing workflow/core facade tests, P6 lease/context/candidate audits, P8-04–P8-08 audits, audit
   manifest, and module database/process boundaries.

## Objective

Publish one typed generic Worker Control Facade for trusted external runner composition. It replaces
ad hoc direct repository/service composition while exposing only validated DTO operations necessary to
register a worker, reconcile bounded work, claim one compatible target, renew an active lease, compile
context, enter wait, release/fail, record `executed-not-recorded`, record candidate completion, and reap
expiry. It is not a generic operator CLI, an unauthenticated server, or an API for an agent/model.

The façade enforces available capability checks and preserves token fencing. It returns bounded receipts
and mapped stable errors; it never returns a storage provider, repository, transaction, raw Vector
configuration, profile secrets, complete queue dump, arbitrary record body, or another worker's lease.

## Required public operations and constraints

Define request/result DTOs and stable errors for the following minimum operations:

| Operation | Required behavior |
| --- | --- |
| `registerWorker` / `renewWorker` | Delegate P8-04 exact profile/grant registration; no target authority. |
| `reconcileOnce` / `notifyConditionSatisfied` | Delegate P8-08 bounded reconciliation/condition notification with batch/time bounds and safe status. |
| `claimOne` | Delegate P8-05 capability-aware atomic claim. Request identifies active worker registration/grant and idempotency; receipt includes only its attempt/lease/selected profile/target-safe identity. |
| `heartbeat` | Renew only caller-held live token-fenced lease under bounded duration policy. |
| `compileContext` | Delegate existing deterministic context compiler only with active capability; return transient redacted rendering/bundle receipt, not core dependencies. |
| `enterWait`, `release`, `fail` | Delegate P8-06/P6 lifecycle with source idempotency. No direct state setter. |
| `markExecutedNotRecorded`, `recordCandidate`, `complete` | Preserve existing P6 observed-candidate/external-effect requirements and token fencing. Do not allow agent text to substitute runner observation. |
| `reapExpired` / `getAttemptStatus` | Return only safe caller/authorized operational status; never a cross-worker administration interface. |

Decide how the runner authenticates to this in-process/library boundary without adding remote HTTP/gRPC:
use an explicit injected runner principal/capability verifier or equivalent host-controlled adapter. The
agent process never receives the facade object, its principal, or lease capability except through later
manifest-filtered role tool DTOs.

## Numbered delivery steps

1. **Design the façade boundary.** Publish exact DTOs, redacted result envelope, caller identity/
   authorization model, idempotency, availability/error mapping, correlation propagation, and method
   lifecycle preconditions. Reconcile existing `VdbCommandContext` broad services with a separate
   `WorkflowWorkerControlFacade`; do not reuse CLI command parsing or expose repositories.
2. **Compose existing services safely.** Instantiate projection repository/reconciliation, attempt lease,
   context bundle, candidate, P8 worker/profile/wait services in `ContextFactory` or a dedicated runner
   runtime factory. Ensure normal CLI/module command contexts still do not accidentally gain broad
   runner authority. Export only DTO interfaces/factory seams needed by an external runner host.
3. **Enforce authority and redaction.** Bind operations to registered worker/grant and active lease where
   required; validate ownership before returning context/attempt state; normalize error codes and bounded
   recovery hints; redact secrets/paths/output; avoid profile/capability enumeration that aids unrelated
   workers. A missing service/provider/module fails closed as unavailable.
4. **Test direct façade behavior.** Add unit/contract tests with fake service ports and integration tests
   against core services: authorized happy operation delegation, wrong worker/principal, stale token,
   expired grant/lease, unavailable provider, invalid input, source-key conflict, read-after-rejection,
   context render redaction, and no raw repository/storage escape. Verify no agent/module obtains this
   façade through `VdbCommandContext` or command registration.
5. **Add strict operator audit.** Register Phase 08 runner-control audit against PostgreSQL with generated
   worker/profile/target/attempt fixtures. Prove only a valid worker can register/reconcile/claim/renew/
   compile/transition/record through the DTO boundary; stale/foreign/unknown callers fail without state
   mutation; queue/attempt/candidate histories stay token-fenced; and all fixtures are removed/absent.
   The audit must not invoke Cline, an HTTP endpoint, or a real model.
6. **Validate and commit.** Run focused core tests, typecheck/lint, migration checks if composition
   changes add persistence, audit manifest/matrix checks, strict audit, and `git diff --check`; refresh
   dossier evidence and commit only P8-09 artifacts. **Proposed commit message:**
   `P8-09: Add worker control facade`

## Implementation notes

- Normal `ContextFactory` currently wires only `workflowTargets`, `workflowReadiness`, and
  `workflowCandidates`; projection, lease, reconciliation, and context services are not exposed in
  `VdbCommandContext`. Treat this absence as intentional and add a separate narrow composition seam.
- `WorkflowContextService.compile()` provides transient rendered content and durable safe receipt. Preserve
  its active-lease checks and do not persist raw prompt text through the control façade.
- `RunnerIngestionCoordinator` is an SDLC host-side adapter that uses existing public candidate/ingestion
  seams. It is not a generic worker control service and must not be pulled into core.
- Keep transport-neutral interface design, but defer HTTP/gRPC/MCP server transport and operator CLI.

## Explicit non-goals

Do not run a polling loop, launch Cline, add agent tools/manifests, expose the full CLI or
`VdbCommandContext` to runners/agents, implement remote authentication/HTTP/gRPC, add a generic queue
browser, or change SDLC question/successor semantics.

## Definition of done

`P8-09` is `proven` only when strict PostgreSQL/operator evidence proves a narrow trusted runner can
compose every required existing generic lifecycle operation through a token-fenced, redacted DTO façade,
while agents, modules, foreign workers, stale leases, and unavailable capabilities cannot bypass core
repositories or authority boundaries.
