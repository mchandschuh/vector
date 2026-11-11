# Step P8-11 — Assemble attempt-bound tool manifest and pull worker

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-11`. Workflow mapping: §§21–24, 27–28, 46–47, and 53–55.

Prerequisites: P8-05 capability-aware claims, P8-08 reconciliation, P8-09 Worker Control Facade, and
P8-10 trusted tool descriptors are proven. This step may claim the registered P8-07 clarification-author
target, compile its existing deterministic context, and construct its manifest. It must not invoke Cline
(P8-12), persist tool output/question state (P8-13), answer a human, or execute a repository.

## Required reading

1. [`../todo.md`](../todo.md) P8-11, manifest/pull-worker coverage entries, dependency chain, invariants,
   and deferrals; P8-05/P8-08/P8-09/P8-10 actual contracts and strict evidence.
2. [`../../../../workflow/workflow_module_detailed_design.md`](../../../../workflow/workflow_module_detailed_design.md)
   §§21–24, 27–28, 46–47, 51–55, and 58–59.
3. `src/core/workflow/{contracts,WorkflowLeaseService,WorkflowContextService,WorkflowReconciliationService}.ts`,
   P8 Worker Control Facade, profile/worker/wait/tool contracts, and relevant migrations/repositories.
4. `modules/sdlc/index.mjs`, P8-07 SDLC role/target/context providers, and P8-10 descriptor declarations.
5. `src/core/modules/{domainModule,NodeModuleLoader,TrustedModuleRuntimeLoader,moduleRegistry}.ts` and
   module source identity contracts.
6. `automation/interactive_hello_world.js` and automation session runners only as negative examples of
   process-local broad-tool execution; do not reuse them as workflow authority.
7. Existing workflow context/lease tests, module runtime tests, Phase 06 queue/lease/context audits, and
   process-skill fixture/cleanup rules.

## Objective

Implement one external, bounded `vector-agent-runner` host loop that uses P8-09 only to register/renew one
worker, reconcile bounded work, claim at most one capability-matched target, compile context, and build a
canonical attempt-bound tool manifest. The manifest is the sole input to later P8-12 session setup; it pins
exact target, selected profile/grant, module source/descriptor identities, context/package digest, lease
expiry, correlation/session-start identity, allowed operation IDs, schemas, and response controls.

The worker remains a pull client. Vector owns durable registrations/projections/attempts; the runner owns
poll timing/backoff/process cleanup. There is no permanent in-memory queue, server push, daemon supervisor,
remote transport, concurrent claim batch, or implicit worker trust.

## Required manifest contract

Define a canonical, digestable DTO such as `AttemptToolManifest` with:

- manifest ID/version/digest and created/expiry timestamps; exact attempt/lease/worker registration/profile/
  grant identities; immutable target/repository scope; correlation ID and a host-generated fresh session
  request ID—not an agent-chosen session ID;
- exact context bundle/package/policy/input references and rendered-prompt digest, with transient rendered
  prompt delivered only to the host/session path and never stored in the manifest if it contains prose;
- verified module ID/version/source integrity for every selected descriptor; deterministically sorted allowed
  operation IDs; descriptor digests; request/result schema versions; mutability, response-size, redaction,
  and invocation timeout limits;
- explicit lease/profile/context/module/descriptor availability preconditions and a stable failure envelope;
  and
- no raw lease claim token in agent-visible manifest fields, no database credentials/config, no provider API
  key, no arbitrary filesystem path, no unbounded prompt/transcript, and no tool not selected for the exact
  profile/target.

Construct it only after P8-09 `claimOne` returns a current matching lease and `compileContext` returns
`compiled`. Re-read/validate active lease, target/profile/grant, bundle target/input, descriptor source, and
expiry immediately before delivery. An identical manifest request must be idempotent only for the same exact
attempt/bundle/descriptor set; changed inputs or a stale lease conflict/non-mutate rather than silently
replace an existing manifest.

## Numbered delivery steps

1. **Design worker lifecycle and manifest identity.** Define runner configuration (non-secret worker ID,
   profile advertisement reference, `maxClaims=1`, poll/backoff/budget), signal/cancellation handling,
   attempt/session correlation, idempotency keys, and manifest expiry/revocation behavior. Specify which safe
   manifest receipt is durable and which rendered/context content stays transient. Align ordering with P8-09
   operations: register/renew → reconcile → claim one → compile context → descriptor selection → manifest.
2. **Implement core/runner manifest assembly.** Add generic manifest assembler/repository only if P8-01
   requires durable manifest receipts; otherwise retain transient host construction with durable attempt/context
   references. Resolve descriptor factories only from P8-10 verified module registry and filter by exact
   selected P8-03/P8-07 profile/capability. Validate canonical sort/digest/source identity and fail closed on
   any unavailable/mismatched component. Never give an agent a Worker Control Facade or raw capability.
3. **Implement bounded pull-loop shell.** Add a separate external runner library/process entrypoint, not a
   core CLI command. It registers/renews, performs bounded reconcile/poll/backoff, claims one compatible
   target, compiles context, produces a manifest/session-start request, records safe host status, and releases/
   fails safely only according to later lifecycle policy. It must clean temporary host state on stop and not
   execute Cline in this row.
4. **Focused tests.** Prove deterministic manifest bytes/digest/order, profile-specific descriptor filtering,
   one matching claim, no-match idle behavior, duplicate request replay, stale lease/grant/context/profile/
   descriptor/source rejection, transient prompt non-persistence, no agent-visible secrets/token/facade,
   `maxClaims=1`, cancellation/backoff behavior, and no second active repository-scope claim. Every rejected
   persistent request has named read-after-rejection manifest/attempt/lease assertions.
5. **Strict fresh-process PostgreSQL audit.** Register a Phase 08 manifest/pull-worker audit with generated
   profile/worker/target/context/descriptor fixtures. Prove registered/reconciled clarification target →
   capability-matched claim → redacted compiled context → pinned manifest, restart-safe poll state, no-match
   behavior, stale/revoked rejection, source-integrity/descriptor filtering, and teardown/absence. Do not
   invoke Cline, Git, Phase 02 ingestion, or a human answer in this audit.
6. **Validate and commit.** Run focused core/module/runner tests, typecheck/lint, migration checks if added,
   audit manifest/matrix coverage, strict audit, and `git diff --check`; record all evidence in the dossier
   before committing only P8-11 artifacts. **Proposed commit message:**
   `P8-11: Add attempt-bound worker manifest`

## Implementation notes

- `WorkflowContextService.compile()` already requires/rechecks an active lease and returns transient rendered
  content plus a durable safe bundle receipt. Do not rebuild/redact context independently in the runner.
- `WorkflowCandidateService` and `RunnerIngestionCoordinator` are not needed for a clarification-author
  attempt; P8-15 later consumes them for implementation work.
- P8-10 descriptor admission validates module release metadata, but P8-11 is the first exact profile/attempt/
  context selection point. A descriptor present at startup is not automatically agent-visible.
- Use an injected clock/abort/sleep interface for pull-loop tests. Never prove durable scheduling through an
  unbounded `setInterval` test or a status file alone.

## Explicit non-goals

Do not start Cline, adapt to `extraTools`/MCP, execute a descriptor, persist a question, enter a wait, create
a successor, send notifications, run Git/build/test, ingest Phase 02 observations, add daemon supervision,
or support multiple concurrent repository writers.

## Definition of done

`P8-11` is `proven` only when strict fresh-process evidence proves one external registered worker can
safely pull one compatible reconciled target and produce a deterministic, source/profile/context/lease-bound,
secret-free tool manifest, while invalid/stale/mismatched inputs cannot create agent-visible authority or a
second active claim.
