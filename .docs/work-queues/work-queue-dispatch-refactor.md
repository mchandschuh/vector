# Work-queue dispatch refactor

## Purpose

Vector already has the durable mechanics needed to discover eligible work, place
it in a queue, lease it to a worker, and recover an expired lease. The current
`AgentWork` definition adds an agent-specific output, validation, and
materialization lifecycle on top of those mechanics.

This refactor separates the generic work-queue lifecycle from the AgentWork
model. A work definition should describe what becomes dispatchable and what
process to run. The process owns its domain actions, including direct Vector
mutations. Vector owns queue projection, leasing, monitoring, and the generic
attempt disposition.

The intended flow is:

```text
dispatch YAML/JSON
  -> readiness evaluation
  -> queue projection
  -> worker claim and lease
  -> shell command / script
  -> process logs and exit status
  -> generic attempt disposition
```

For example, a habits dispatch can invoke `langgraph-exec`, and the graph can
invoke the Vector CLI or Vector HTTP API directly. Vector does not need to
understand the graph's internal actions or materialize a structured AgentWork
result.

## Scope

The first version should provide only the core path:

- load a work-queue dispatch definition from YAML or JSON;
- apply a named set of common defaults;
- select parameterized target and readiness providers;
- discover eligible exact record versions from journal changes;
- enqueue and deduplicate work;
- claim work with the existing lease and heartbeat mechanics;
- execute a configured command or script with arguments;
- expose bounded work-item properties to the process;
- monitor stdout/stderr and process completion;
- map process outcomes to the generic queue attempt disposition.

The first version should not add a new domain materialization framework, a
general transaction coordinator for child processes, or a new agent protocol.

## Terminology

### Work-queue dispatch definition

A `WorkQueueDispatchDefinition` is the normalized configuration for one kind of
automatically discovered work. It contains the dispatch identity, event
selection, target selection, readiness, invocation, and optional overrides to
the standard operational defaults.

It replaces `AgentWorkDefinition` as the general concept. Existing AgentWork
definitions can be adapted as a compatibility path with an invocation kind of
`agent`, but new command-driven work should use the generic dispatch shape.

### Dispatch profile

A `WorkQueueDispatchProfile` is a named set of common defaults. The first
profile should be `work-queue.standard`. Profiles keep individual dispatch
files focused on domain-specific choices.

### Attempt disposition

An attempt disposition is the generic operational result of running a leased
process. It is not a domain record, a materialization receipt, or an AgentWork
output.

The initial dispositions are:

```text
complete
release
fail
executed-not-recorded
```

They correspond to the existing lease operations:

```text
complete                 process succeeded
release                  retryable failure with no known external effect
fail                     terminal process failure
executed-not-recorded    the process may have performed an effect, but its final
                         disposition could not be recorded safely
```

The existing names may remain at the protocol boundary initially. A later API
can use clearer names such as `finishAttempt` or `recordDisposition` without
changing the persisted semantics.

## Declarative definition format

Definitions may be YAML or JSON. YAML is the preferred authoring format because
the common case should be understandable to a person reviewing a module.

The document has a closed, versioned top-level shape:

```yaml
apiVersion: vector.dev/work-queue-dispatch/v1
kind: WorkQueueDispatchDefinition

id: habits.score
version: 1.0.0
description: Score a habit definition.

defaults: work-queue.standard

events: {}
target: {}
readiness: {}
invoke: {}
```

The runtime loads the definition from a verified module release. Relative
artifact paths are resolved under that release. The normalized definition,
resolved provider identities, default profile identity, and referenced artifact
digests form the dispatch descriptor identity.

The first version should reject unknown top-level fields and unknown fields in
each closed section. Configuration is declarative; it does not contain
JavaScript, expressions, callbacks, or embedded credentials.

## Standard defaults

The common operational behavior belongs in `work-queue.standard` rather than
in every dispatch file:

```yaml
apiVersion: vector.dev/work-queue-profile/v1
kind: WorkQueueDispatchProfile

id: work-queue.standard
version: 1.0.0

events:
  use: core.events.record-changes
  with:
    recordEvents:
      - record-created
      - record-version-created
    relationshipEvents: []
    predicates: []

target:
  use: core.target.event-record-version
  with:
    exact: true

queue:
  priorityClass: background
  maxTargetsPerSourceChange: 1
  deduplication:
    key:
      - dispatch.id
      - dispatch.version
      - target.namespace
      - target.logicalId
      - target.recordId
      - target.version
      - inputDigest

freshness:
  mode: current-target-required
  recheckAt:
    - queue-admission
    - claim
    - invocation

lease:
  durationMs: 60000
  heartbeat:
    intervalMs: 15000
  execution:
    maxRuntimeMs: 600000
  disposition:
    onExitCodeZero: complete
    onNonZeroExit: fail
    onTimeout: fail
    onLeaseLoss: executed-not-recorded
    onResultUnreadable: executed-not-recorded

monitor:
  enabled: true
  use: core.monitor.process-log-summary
  with:
    streams:
      - stdout
      - stderr
    limits:
      maxBytes: 65536
      maxLines: 1000
```

These are defaults, not requirements that every definition repeat. A dispatch
may override a value when its domain needs different behavior, subject to the
runtime's general bounds.

## Default extraction and normalization

Vector expands a dispatch definition during admission:

1. Load the YAML or JSON document.
2. Resolve `defaults` to a named profile.
3. Merge the profile and dispatch overrides.
4. Resolve each named provider and validate its `with` parameters.
5. Resolve and digest referenced artifacts.
6. Infer the verified module release identity.
7. Validate the fully expanded definition.
8. Compute the descriptor digest.
9. Store the expanded identity with activation and queue projections.

Merge rules should remain simple:

```text
maps       recursively merge
scalars    dispatch value replaces the profile value
arrays     dispatch array replaces the profile array
provider parameters
           recursively merge only when the provider is unchanged
unknown fields
           reject
```

Already queued work retains the expanded definition identity. Changing a
database default or module profile must not silently change an existing queue
item.

## Events and target selection

The standard profile handles the common record-event path. A dispatch normally
only supplies the logical types it cares about:

```yaml
events:
  with:
    logicalTypes:
      - habit
```

The standard target provider resolves the event's exact record version. The
target retained in the queue includes:

```text
namespace
logicalId
recordId
version
versionDigest
```

The queue must not silently retarget a work item to a newer current version.
When freshness requires the current target, a changed record makes the queued
projection stale and the newer journal event produces the next candidate.

## Parameterized readiness providers

The current readiness interface is trusted code, but each provider currently
receives its behavior through a code-defined implementation. The declarative
form should select a provider by stable name and pass bounded parameters:

```yaml
readiness:
  use: core.readiness.record
  with:
    logicalTypes:
      - habit
    schemaLogicalId: schema_habits_habit
    requireCurrent: true
    fields:
      /payload/status:
        in:
          - candidate
          - active
```

`core.readiness.record` is a proposed reusable provider for the common record
case. It combines exact-target, logical-type, current-target, schema, and simple
field checks.

The provider registry supplies:

```text
provider ID
provider version
parameter schema
configured provider implementation
```

Admission validates the `with` object against the provider parameter schema.
The normalized provider identity and parameters contribute to the dispatch
descriptor digest.

Domain-specific providers remain possible when simple record checks are not
enough. They are still selected by name and configured declaratively. No
special `semantic` section is required:

```yaml
readiness:
  use: habits.score-eligible
  with:
    allowedStatuses:
      - candidate
      - active
```

`habits.score-eligible` is an example of a future provider name, not a provider
currently published by the habits module.

The generic readiness result remains a decision over the exact target. The
queue only receives work for the dispatchable outcome. The first generic
outcome vocabulary should be small:

```text
ready
not-ready
blocked
stale
unverifiable
```

The existing `WorkflowReadinessOutcome` vocabulary and compatibility adapters
remain relevant during migration. Domain-specific meanings should not be moved
into core merely to support the new YAML format.

## Shell invocation

The initial invocation kind is `shell`. It is intentionally simple and assumes
the configured command is trusted code. Security isolation, command allowlists,
and sandboxing are not part of this refactor.

```yaml
invoke:
  kind: shell
  command: langgraph-exec
  arguments:
    - run
    - "${dispatch.artifacts.graph.path}"
    - --input
    - "${work.input.file}"
    - --debug
  environment:
    VECTOR_SERVER_ENDPOINT: "${runtime.vector.endpoint}"
```

The executor starts the configured command, captures stdout and stderr, applies
the lease execution timeout, and records the exit status and duration. A
definition may invoke any trusted command or script available to the worker:

```yaml
invoke:
  kind: shell
  command: /opt/vector-work/score-habit.sh
  arguments:
    - "${work.target.namespace}"
    - "${work.target.logicalId}"
    - "${work.target.recordId}"
    - "${work.target.version}"
```

`command` and `arguments` are separate fields. The initial implementation may
use the host's normal child-process mechanism and does not need to add a second
security policy layer.

## Work-item properties

The shell executor needs a way to pass the claimed work item into a command.
Use a small property-token syntax rather than expressions:

```text
${dispatch.id}
${dispatch.version}
${dispatch.descriptorDigest}
${dispatch.module.id}
${dispatch.module.version}
${dispatch.module.root}
${work.attemptId}
${work.sourceIdempotencyKey}
${work.inputDigest}
${work.input.file}
${work.target.namespace}
${work.target.logicalId}
${work.target.recordId}
${work.target.version}
${work.target.versionDigest}
${runtime.vector.endpoint}
${runtime.worker.instance}
```

Structured values can be serialized explicitly:

```text
${json:work.target}
${json:work.context}
${json:work.changedRefs}
```

The worker creates `${work.input.file}` for each attempt. The file contains
bounded JSON describing the dispatch, attempt, exact target, and readiness
context. It is an execution input, not a durable domain record.

The lease claim token is not a normal work-item property. Lease protocol calls
remain worker-owned. A later transaction/session feature may provide explicit
runtime environment variables for a Vector work session, but that is separate
from ordinary interpolation.

## Process monitoring

Monitoring is observational. It reviews the logs of the running shell process
and does not decide whether Vector mutations occurred.

The standard monitor captures:

```text
stdout
stderr
exit code
start time
finish time
duration
bounded line/byte counts
```

The default terminal summary may include:

```json
{
  "exitCode": 0,
  "durationMs": 4812,
  "stdoutBytes": 1840,
  "stderrBytes": 923,
  "warningCount": 0,
  "errorCount": 0,
  "finalErrorLines": [],
  "summary": "Process completed successfully."
}
```

The default monitor should be controlled by application configuration. A
database-backed configuration row can hold the default monitor settings, for
example:

```json
{
  "key": "work-queue.monitor.default",
  "version": 1,
  "payload": {
    "enabled": true,
    "provider": "core.monitor.process-log-summary",
    "parameters": {
      "streams": ["stdout", "stderr"],
      "maxBytes": 65536,
      "maxLines": 1000
    }
  }
}
```

An application switch can select the global mode:

```text
VECTOR_WORK_MONITORING=inherit
VECTOR_WORK_MONITORING=on
VECTOR_WORK_MONITORING=off
```

The intended precedence is:

```text
VECTOR_WORK_MONITORING=off
  overrides everything

dispatch override
  overrides the database default

database default
  overrides the built-in standard monitor
```

The initial implementation should provide deterministic process-log summaries.
An LLM-based log summarizer is not required for this refactor.

## Process result and attempt disposition

There is no required domain `resultSchema` in this model. The process exit code
is sufficient for the common case.

The worker maps process outcomes using the expanded lease disposition policy:

```text
exit code 0
  -> complete

non-zero exit code
  -> fail

configured retryable process outcome
  -> release

timeout, lease loss, or inability to determine whether the process completed
  -> executed-not-recorded
```

A command may optionally emit one final JSON object on stdout to provide a
human-friendly summary and changed references:

```json
{
  "status": "succeeded",
  "summary": "Habit score created and linked.",
  "changedRefs": [
    {
      "namespace": "personal-habits",
      "logicalId": "habit-score.morning-study",
      "recordId": "habit-score-morning-study-v1",
      "version": 1
    }
  ]
}
```

This object is process observation, not a Vector materialization request. It is
optional and is not needed to mark a zero-exit process complete. If parsing the
optional object fails, the worker still has the exit code and process monitor
result for disposition.

The worker may retain a small process result such as:

```json
{
  "status": "succeeded",
  "exitCode": 0,
  "durationMs": 4812,
  "summary": "Habit score created and linked.",
  "changedRefs": []
}
```

This is distinct from the current AgentWork `resultSchema`, which requires an
agent output envelope containing `outputContractId`, `outcomeKind`, input
references, input digest, and a domain `result` object.

## Shell-owned mutations

The child process is responsible for domain work. For habits it may invoke:

```text
vector --json habits score ...
vector --json --command-file ...
Vector HTTP APIs
langgraph-exec graphs that invoke those commands
```

The work-queue infrastructure does not inspect, validate, or materialize those
mutations. It only provides the exact work input and the process lifecycle.

This means a partial mutation is handled by the invoked process, its command
protocol, or a later reconciliation workflow. The queue does not infer a
rollback from a non-zero exit code.

## Transaction and rollback boundary

An environment variable alone does not create a cross-process transaction.

This is only metadata:

```text
VECTOR_WORK_SESSION_ID=...
```

Rollback requires Vector mutations to participate in an explicit transaction or
work-session protocol. That would require a later contract for opening a
session, binding mutations to it, and committing or rolling it back.

The initial dispatch refactor does not implement that protocol. It assumes
commands perform their own mutation and reconciliation behavior.

## Complete habits example

The minimal habits dispatch can therefore be:

```yaml
apiVersion: vector.dev/work-queue-dispatch/v1
kind: WorkQueueDispatchDefinition

id: habits.score
version: 1.0.0
description: Score an exact habit definition.

defaults: work-queue.standard

events:
  with:
    logicalTypes:
      - habit

readiness:
  use: core.readiness.record
  with:
    logicalTypes:
      - habit
    schemaLogicalId: schema_habits_habit
    requireCurrent: true
    fields:
      /payload/status:
        in:
          - candidate
          - active

invoke:
  kind: shell
  command: langgraph-exec
  arguments:
    - run
    - "${dispatch.module.root}/graphs/habits-score.graph.yml"
    - --input
    - "${work.input.file}"
    - --debug
  environment:
    VECTOR_SERVER_ENDPOINT: "${runtime.vector.endpoint}"
```

The graph or script invoked by this definition directly performs the habit-score
record and `scoreFor` relationship mutations. A zero exit code closes the queue
attempt successfully; a non-zero exit code fails it according to the standard
profile.

## Migration boundary

The existing AgentWork path remains a compatibility path while the generic
dispatch path is introduced. The new shell dispatch path must not require:

```text
AgentWorkOutputContract
AgentWorkFinalOutputNormalizer
AgentWorkFinalOutputService
AgentWorkMaterializer
AgentWorkMaterializationReceipt
AgentSessionFinalOutput
```

The generic queue components remain reusable:

```text
target resolution
readiness evaluation
queue projection
claim
heartbeat
lease expiry
attempt disposition
```

The implementation should first add the generic dispatch representation and
shell executor, then migrate one simple domain workflow. It should not redesign
the existing AgentWork materialization path at the same time.

## Non-goals

This refactor does not add:

- a new Vector action facade for every work definition;
- a general child-process transaction or rollback system;
- shell sandboxing or command allowlists;
- an LLM log summarizer;
- a required structured stdout result schema;
- domain-specific materialization in core;
- a new human approval workflow;
- a replacement for the existing queue lease and heartbeat persistence.

The intended first result is a small, usable path:

```text
load dispatch YAML
  -> discover ready records
  -> queue exact work
  -> run command with work-item arguments
  -> monitor logs
  -> map process outcome to lease disposition
```