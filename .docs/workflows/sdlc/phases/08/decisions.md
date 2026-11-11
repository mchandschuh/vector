# Phase 08 Decision Register — Durable Agent Workflow

This register is the closed contract for P8-01. It is consumed by the ordered
implementation rows in [`todo.md`](./todo.md) and the machine-readable adoption
registry in [`decision-adoption.json`](./decision-adoption.json). A decision here is
not runtime evidence: each later row must implement and prove its own contract.

## Adoption rule

Phase 08 extends the generic Workflow control plane without turning it into an SDLC
subsystem. Core owns generic durable coordination and DTO boundaries; the SDLC module
owns language, role, target, readiness, clarification, successor, and review meaning;
the external runner owns model/tool/Git/process execution and host observations; a
human owns answers and acceptance authority. Modules own no PostgreSQL DDL.

The direct `automation/interactive_hello_world.js` experiment is process-local context
only. It is not a durable worker, queue, wait, manifest, Phase 02 receipt, or review
proof.

## Closed terms and ownership

| Term | Stable identity and minimum provenance | Owner | Explicit non-owner / availability gate |
| --- | --- | --- | --- |
| Raw command/intake | source idempotency key, exact actor, canonical command digest, correlation ID, exact supplied scope references | SDLC intake | Never infer architecture, criteria, tests, repository, policy, or authority from text; P8-02 must prove exact persistence |
| Execution requirement | requirement version/digest, exact target/provider references, opaque required profile/capability IDs, provenance | Domain provider read through Workflow | Core does not branch on SDLC names; unavailable, stale, ambiguous, or non-dispatchable requirements fail closed |
| Agent profile | immutable `profileId`, positive declaration version, canonical descriptor digest, opaque role/capability IDs, source/module provenance | Workflow/core identity; domain module vocabulary | Not a credential, process identity, transcript, shell grant, or human authority; disabled/superseded/untrusted declarations are unavailable |
| Worker registration | worker instance, registration generation, source idempotency key, exact profile references, grant digest, safe liveness timestamps | Workflow/core | Registration is admission data, not a target lease or execution authority; no endpoint, token, secret, or raw host environment |
| Capability grant | canonical sorted capability set tied to an enabled exact profile declaration and registration digest | Workflow/core | Cannot exceed the profile declaration or bypass target requirements; expiry/revocation is fail-closed |
| Queue projection | exact registered target/readiness projection, scheduling hint, repository scope, deterministic ordering | Workflow/core | Never an arbitrary job list or `enqueue(task)` API; only fresh domain `auto-dispatch` readiness may activate it |
| Attempt/lease | attempt ID, lease ID/token fence, worker registration, target, profile/grant digest, source idempotency, expiry | Workflow/core | Sole attempt-scoped coordination authority; agent tools never receive raw lease/database authority |
| Agent tool definition | globally unique operation ID, descriptor/API/schema version, verified module source, exact profile/capability references, canonical digest, schemas, bounds/redaction, executor contract | Trusted module declaration validated by core | Not a CLI command, automatic grant, arbitrary imported code, MCP authorization, or broad repository/storage access |
| Attempt manifest | manifest/version/digest, exact attempt/lease/worker/profile/grant/target/context/descriptor identities, expiry, fresh host session request | Runner host composed from core/module DTOs | Must be secret-free and attempt-bound; no raw token, credentials, or prose persistence; stale components fail closed |
| Session | host-generated fresh session/request correlation, manifest digest, safe start/finish/disposition facts | External runner | No transcript checkpoint or same-session continuation in Phase 08; session output is not evidence or acceptance |
| Wait/condition | wait ID, exact attempt/target, opaque condition reference, reason, source digest, correlation, resolution disposition | Workflow stores generic linkage; SDLC owns clarification meaning | Entering wait retires the lease; a condition signal dirties exact registered targets but never answers, asserts readiness, or enqueues directly |
| Runner result/evidence | host-observed Git/terminal/Phase 02 receipt references, candidate sequence, bounded redacted diagnostics, disposition | Runner and Phase 02 ingestion | Agent claims and passing commands are untrusted; candidate completion is not review acceptance; unknown effects are not blindly repeated |
| Human answer | exact clarification/question/wait refs, human actor, expected version/CAS, normalized policy value, source idempotency/correlation | Human/client through SDLC façade | Agent/service/foreign human cannot answer; an answer creates successor provenance and re-evaluation eligibility, not direct queue/lease/session authority |
| Review | exact candidate/receipt packet, independent reviewer profile/worker/session exclusions, review disposition | SDLC review policy and human acceptance boundary | Implementor cannot self-review or self-accept; review does not manufacture Phase 02 evidence |

## Cross-cutting invariants

1. **Canonical identity:** persistent digests use a documented canonical serialization;
   caller object insertion order is never identity. Same source key and same canonical
   input replays as unchanged; the same key with different canonical content is a
   non-mutating conflict.
2. **Correlation immutability:** every attempt-bound artifact retains exact immutable
   references to its target, worker registration, profile/grant, context/package,
   manifest, and session where applicable. A later successor receives fresh attempt
   and session identity.
3. **Failure closed:** missing, malformed, stale, disabled, expired, ambiguous,
   untrusted, cross-namespace, or incompatible inputs return a bounded stable error
   envelope and do not create hidden state. Every rejected mutation needs a named
   read-after-rejection assertion.
4. **Authority partition:** the agent may propose bounded content only. It cannot answer
   humans, approve/accept, self-review, dispatch, alter readiness, create evidence,
   access database credentials, or receive the operator CLI/context/repository.
5. **Durable coordination:** PostgreSQL is authoritative for Workflow state; queue
   membership is a rebuildable readiness projection; claims use exact revalidation,
   deterministic ordering, write-scope exclusion, and token fencing.
6. **Observed evidence:** host observations and Phase 02 receipts remain distinct from
   model/session text. `executed-not-recorded` is reconciled without repeating an
   unknown external effect.

## Stable error and receipt envelope

Public DTO façades use a bounded result shape with `operationId`, `status`,
`sourceIdempotencyKey`, `correlationId`, safe exact references, and a stable error
object when rejected:

```text
{ operationId, status, sourceIdempotencyKey, correlationId,
  receipt: { exactRefs, digest, createdOrReplayedAt },
  error: { code, reasonCode, retryable, recoveryHint } }
```

Errors never include credentials, database configuration, raw lease tokens, unbounded
prompts, raw tool arguments/results, or arbitrary record bodies. `created`, `unchanged`,
`pending`, `rejected`, `unavailable`, and `conflict` are distinct statuses; a successful
receipt never implies readiness, claim, execution, or acceptance unless its owning row
explicitly says so.

## Preserved deferrals

Phase 08 does not promote general product discovery, arbitrary record discovery or
enqueue, durable transcript checkpoints, same-session continuation, parent/child agents,
callbacks/webhooks/notifications, remote HTTP/gRPC/MCP server installation, browser or
network authority, worker fleets, concurrent repository writers, daemon supervision,
merge/push/deploy, model escalation, calibrated scoring, or general-language support.

## Row ownership map

| Rows | Owns |
| --- | --- |
| P8-01 | This closed vocabulary, adoption, static boundary audit |
| P8-02 | Bounded human raw-command provenance and supplied intake draft |
| P8-03–P8-05 | Generic profile identity, worker grants, and capability-aware claims |
| P8-06 | Generic wait and attempt-condition linkage |
| P8-07–P8-08 | SDLC role/target semantics and bounded reconciliation |
| P8-09–P8-12 | Runner DTO control, trusted tool admission, manifest, restricted fresh Cline session |
| P8-13–P8-14 | Agent question/wait and human answer/successor/requeue |
| P8-15–P8-17 | Host observations, recovery, and independent review dispatch |
| P8-18–P8-19 | Separate JavaScript and Python real-agent reference proofs |
| P8-20 | Audit matrix, executable ownership, aggregate final gate, and promotion decision |