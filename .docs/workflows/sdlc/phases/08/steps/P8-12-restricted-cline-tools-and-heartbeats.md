# Step P8-12 — Run Cline with pinned role tools and manage heartbeats

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-12`. Workflow mapping: §§13, 21–24, 27–28, 46–47, and 53–55.

Prerequisite: P8-11 is proven. The runner must supply a current attempt-bound manifest and host-generated
fresh session request. P8-12 starts one restricted Cline session and manages the corresponding active lease;
it does not persist a question/tool result (P8-13), answer a human (P8-14), execute an implementation (P8-15),
or implement durable transcript checkpoint/resume.

## Required reading

1. [`../todo.md`](../todo.md) P8-11 through P8-13, Cline/session/heartbeat coverage entries, dependency
   chain, and checkpoint/MCP transport deferrals; [P8-11](./P8-11-attempt-bound-tool-manifest-and-pull-worker.md).
2. [`../../../../workflow/workflow_module_detailed_design.md`](../../../../workflow/workflow_module_detailed_design.md)
   §§13, 21–24, 27–28, 46–47, 53–55, and 58–59.
3. P8-09 Worker Control Facade, P8-10 descriptor/executor contract, P8-11 manifest contract, and P8-06 wait/
   lease lifecycle contract.
4. `node_modules/@cline/core/dist/types/config.d.ts` (`CoreSessionConfig.extraTools`, tool policies,
   `enableTools`, spawn/team flags), `extensions/mcp/types.d.ts`, and `extensions/mcp/tools.d.ts`.
5. `automation/interactive_hello_world.js`, `automation/lib/orchestrator/tasks/implementor_task.js`,
   planner/reviewer task configurations, and direct telemetry handling. Treat broad `enableTools: true` as a
   negative baseline, not a reusable authorization implementation.
6. `src/core/workflow/WorkflowContextService.ts`, P8-09 control facade, P8-11 runner loop, and existing
   Cline/runner unit test conventions.

## Objective

Implement the runner-owned Cline session adapter that converts exactly one unexpired P8-11 manifest into a
fresh local Cline session with only the selected profile's role tools and explicit approved built-in tool policy.
The adapter owns session creation, manifest-context prompt construction, tool-call dispatch to host-bound
executors, heartbeat cadence, cancellation, cleanup, and safe session disposition recording for P8-16.

Cline is an external execution engine, not Workflow authority. The agent sees no database credentials, Worker
Control Facade, raw lease token, unrestricted Vector CLI, arbitrary MCP configuration, unrelated profile tools,
or unbounded host filesystem/network surface. A session/tool result does not complete an attempt or become
Phase 02 evidence by itself.

## Required session and tool constraints

1. **Fresh session:** derive one host-controlled session ID/request correlation from the manifest; record only
   safe session start/finish/status facts. A successor/requeue later starts a new session. Do not implement
   same-session continuation, transcript persistence in Vector, or Cline checkpoint restoration.
2. **Tool set:** adapt only manifest-selected descriptors to local `extraTools`, with host enforcement of
   descriptor ID, request/result schema, profile/target/attempt/session/expiry binding, timeout, redaction,
   size limits, and stale-lease rejection. Keep a transport-neutral `listTools`/`callTool` provider abstraction
   suitable for future MCP, but do not register an MCP server/settings file or treat MCP as authorization.
3. **Built-ins:** select explicit Cline built-in tool allowlist/policies per role. `enableTools: true` alone is
   insufficient. Disable spawn agents and teams. Clarification author should receive only declared role tools
   and no workspace shell/editor unless its exact profile policy explicitly permits a bounded read operation;
   implementation workspace tools remain runner/IsolatedRunner policy, not a default Cline capability.
4. **Lease liveness:** start heartbeat only after session start and stop it before/with session teardown. Renew
   before bounded expiry using P8-09 active capability; on heartbeat failure, expiry, token stale, cancellation,
   tool timeout, or session error, stop/abort session, disable new tool calls, and return a safe outcome for
   P8-16. Never keep calling tools after uncertainty about lease validity.
5. **Secret-safe observability:** retain safe correlation/session/profile/manifest digest, finish reason,
   bounded tool operation IDs/outcomes, heartbeat state, and redacted errors. Do not persist raw model prompt,
   provider API key, full transcript, arbitrary tool arguments/results, or unrestricted Cline state directory.

## Numbered delivery steps

1. **Design adapter lifecycle.** Define session-start request/result, tool-call authorization sequence,
   heartbeat interval/budget, concurrent tool-call rule, abort/stop/dispose ordering, error/disposition mapping,
   safe telemetry fields, and testable injected Cline clock/timer/provider interfaces. Reconcile P8-11 manifest
   expiry with P8-06 wait/release and P8-16 terminal recovery ownership.
2. **Implement manifest-backed tool provider.** Build host-only provider/adapters from P8-11 descriptors;
   validate invocation schemas before module executor invocation and validate/redact/bound result afterwards.
   Recheck manifest expiry and active lease before each call; reject operation not listed, wrong session/target/
   profile, stale token/lease, invalid input/output, or executor failure without granting fallback CLI access.
3. **Implement Cline adapter and heartbeater.** Construct Cline with runner-held provider credentials, local
   backend as selected by runner policy, explicit tool policies/allowlists, `extraTools`, disabled teams/spawn,
   isolated selected workspace only where profile permits, and a deterministic system prompt. Attach safe event
   listener and heartbeat supervisor; guarantee `stop`/`dispose` on success/failure/cancel and unref/clear timers.
4. **Focused tests.** Use fake Cline/provider/timer/control façade to prove selected tools only, unlisted/wrong
   profile/wrong session/expired manifest/stale lease rejection, request/result schema enforcement, response
   redaction/size cap, built-in tool policy, no raw credentials/control object in prompt/tool context, heartbeat
   starts/stops/renews correctly, failed heartbeat aborts tools/session, cleanup idempotency, and fresh session
   identity. Include named read-after-rejection proof that denied calls do not create question/candidate/attempt
   operations.
5. **Strict adapter audit.** Register a Phase 08 Cline tool/heartbeat audit using a local fake provider or
   deterministic SDK fixture—not paid/live model invocation—to prove manifest-to-`extraTools` restriction,
   no database environment, denied unlisted/stale calls, disabled teams/spawn/MCP settings, safe telemetry,
   heartbeat/liveness containment, and teardown. A separate P8-18 real-agent fixture proves actual model use.
6. **Validate and commit.** Run focused tests, typecheck/lint, audit manifest/matrix coverage, strict adapter
   audit, and `git diff --check`; refresh dossier evidence and commit only P8-12 artifacts. **Proposed commit
   message:** `P8-12: Run Cline with pinned role tools`

## Implementation notes

- The current direct prototype and implementor task call `ClineCore.start()` with `enableTools: true`; this is
  insufficient for the Phase 08 profile boundary. Do not weaken tool policy to preserve prototype behavior.
- `extraTools` is local-runtime-only in the installed SDK. Keep the provider contract transport-neutral but do
  not claim hub/remote/MCP transport support.
- The tool executor must not receive the raw `WorkflowLeaseCapability`; host enforcement may use it internally,
  while tool input carries only safe attempt/session correlation needed for scoped DTO behavior.

## Explicit non-goals

Do not persist a tool invocation/question, answer a human, create a successor/requeue, use direct agent claims
as evidence, integrate IsolatedRunner/Phase 02, implement session checkpoint/resume, allow arbitrary shell/
network/browser tools, or add MCP/HTTP server transport.

## Definition of done

`P8-12` is `proven` only when strict adapter evidence proves one fresh Cline session runs with only an
unexpired manifest-selected role tool set and explicit built-in policy while heartbeats retain lease liveness,
and stale/unlisted/foreign/failed paths stop execution without leaking authority, credentials, or durable
execution evidence.
