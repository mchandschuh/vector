# B0056 — Refactor work-queue dispatch away from AgentWork-specific processing
## STATUS: IN_PROGRESS

## Objective

Replace the AgentWork-specific automated queue lifecycle with a small generic work-queue
dispatch path. Vector owns dispatch definition normalization, readiness, exact target queueing,
leases, transaction sessions, process monitoring, and generic attempt disposition. The invoked
process owns domain actions and may call the Vector CLI or HTTP API directly.

The governing vision is:

```text
dispatch YAML/JSON
  -> readiness evaluation
  -> exact target queue projection
  -> claim and lease
  -> trusted shell/process invocation
  -> Vector work-session mutations
  -> commit or rollback
  -> generic attempt disposition
```

## Governing document

`/home/michael/src/personal/vector/.docs/work-queues/work-queue-dispatch-refactor.md`

## Scope

- Define closed versioned dispatch definitions and named profiles.
- Normalize defaults and calculate immutable dispatch descriptor identity.
- Select parameterized target/readiness providers.
- Preserve exact record-version target identity and freshness checks.
- Reuse durable queue, claim, lease, heartbeat, expiry, and recovery mechanics.
- Bind one server-owned transaction session to each claimed attempt/lease.
- Propagate work-session context through CLI and HTTP requests.
- Execute trusted shell commands with bounded input, environment, and logs.
- Commit or roll back Vector mutations based on process outcome.
- Migrate one representative domain flow.
- Remove obsolete AgentWork-specific queue/output/materialization processing.

## Work-session requirement

Invoked processes receive these reserved environment variables:

```text
VECTOR_WORK_SESSION_ID
VECTOR_WORK_SESSION_TOKEN
VECTOR_WORK_ATTEMPT_ID
VECTOR_WORK_LEASE_ID
VECTOR_WORK_SESSION_ENDPOINT
```

When the complete context is present, Vector CLI and command-file requests must use the session
endpoint and propagate session, attempt, lease, and bearer-token metadata. Partial context,
stale tokens, mismatched attempts/leases, and `--local` execution must fail closed.

The token is never placed in command arguments or logs. Successful process completion commits;
non-zero/retryable failures roll back when safe; lease loss or commit/rollback uncertainty maps
to `executed-not-recorded`. External side effects are never falsely represented as rollbackable.

## Explicit non-goals

- No decomposition/research/design task sequence in this bugfix.
- No general child-process transaction coordinator beyond the lease-associated work session.
- No shell sandbox or command allowlist.
- No required structured stdout result schema.
- No new domain materialization framework.
- No new agent protocol.
- No new human approval workflow.
- No replacement for durable queue lease/heartbeat persistence.

## Preserved baseline

`B0056-01` remains the historical baseline/test-fix record. It established the managed disposable
PostgreSQL and public/control HTTP test boundary and documented the current aggregate blockers.
The obsolete B0056-02 through B0056-60 research sequence was removed and replaced by the
ordered dispatch/work-session steps below.

## Task artifacts

The active work-queue tasks follow the repository bugfix convention under:

`.docs/bugfixes/B0056/steps/`

The retained historical baseline is `B0056-01`. The approved task sequence is:

1. [B0056-02 — Define dispatch, work-session, and test strategy](steps/B0056-02-define-dispatch-work-session-and-test-strategy.md)
2. [B0056-03 — Implement dispatch/profile schemas and normalization](steps/B0056-03-implement-dispatch-profile-schemas-and-normalization.md)
3. [B0056-04 — Implement target/readiness admission and queue projection](steps/B0056-04-implement-target-readiness-admission-and-queue-projection.md)
4. [B0056-05 — Implement lease-associated work sessions and transaction authority](steps/B0056-05-implement-lease-associated-work-sessions-and-transaction-authority.md)
5. [B0056-06 — Implement context-aware CLI and HTTP transport](steps/B0056-06-implement-context-aware-cli-and-http-transport.md)
6. [B0056-07 — Implement trusted process invocation and disposition handling](steps/B0056-07-implement-trusted-process-invocation-and-disposition-handling.md)
7. [B0056-08 — Migrate one representative domain workflow](steps/B0056-08-migrate-one-representative-domain-workflow.md)
8. [B0056-09 — Remove obsolete AgentWork queue processing](steps/B0056-09-remove-obsolete-agentwork-queue-processing.md)
9. [B0056-10 — Validate and close the refactor](steps/B0056-10-validate-and-close-the-refactor.md)

Each implementation task owns its required tests and invariant assertions. The final validation step
requires an explicit invariant-to-test evidence matrix.

## Completion gate

B0056 is complete only when:

- generic dispatch/queue contracts contain no mandatory AgentWork/SDLC/repository assumptions;
- work-session CLI/HTTP propagation is validated;
- non-zero process outcomes roll back Vector mutations when safe;
- lease loss and finalization uncertainty fail closed;
- one domain workflow uses transactional dispatch;
- obsolete AgentWork queue processing is deleted;
- fresh PostgreSQL/HTTP validation passes with fixture teardown; and
- the final review records all limitations and deferred external effects.

`.docs/current-task/*` is intentionally not part of this B0056 task-artifact migration.