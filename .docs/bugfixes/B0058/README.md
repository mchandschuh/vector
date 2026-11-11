# B0058 — Make AgentWork triggers and common readiness declarative
## STATUS: DESIGNED

## Objective

Separate generic AgentWork event selection and structural readiness gates from domain-owned
semantic readiness, and allow safe bounded AgentWork policy parameters to be selected from a
trusted YAML definition configuration.

The completed bugfix will let a definition declare common mechanics such as record-created,
record-version-created, relationship-created, and relationship-retired triggers without
repeating event-matching code. It will also provide reusable core gates for exact target
resolution, provider identity, target type, and current-target/freshness checks. Domain modules
will remain responsible for deciding whether a target is semantically ready for `auto-dispatch`.

YAML will configure declarative policy only. It will not contain executable functions, arbitrary
module paths, credentials, model transcripts, or authority claims. Trusted module code will
continue to provide target providers, semantic readiness providers, context factories, prompt
factories, validators, and materializers.

This is a generic prerequisite for future domains, including habits, but it does not implement
the habits scoring AgentWork definition.

## Task-record policy

This bugfix does **not** require a `.docs/current-task/*` dossier. Implementing agents must
not create, refresh, or modify `/home/michael/src/personal/vector/.docs/current-task/todo.md`,
`notes.md`, or `review.md` for B0058. The B0058 README, selected step file, step completion
record, and cline-iterate run artifacts are the authoritative records for this bugfix. Any
pre-existing `.docs/current-task/*` files are unrelated repository state and must be preserved
without modification.

## Defect

AgentWork currently mixes several concerns:

- `AgentWorkTriggerPolicy` contains event/type/predicate arrays, but discovery matching and
  source-reference extraction are implemented inside the server cycle.
- Definitions repeat trigger arrays and bounds in executable `.mjs` files.
- Existing readiness providers repeat exact-record lookup, input-reference validation,
  deterministic reference sorting, digest construction, scheduling tie-breakers, and
  fail-closed outcomes.
- The generic readiness contract contains SDLC-specific outcomes such as
  `needs-more-design` and `needs-smaller-planned-commit`.
- The only current runtime configuration for AgentWork readiness is environment-based cadence,
  pause, concurrency, batch size, and one namespace fallback. There is no trusted YAML schema
  for selecting a definition's common trigger/readiness parameters.
- Core must not infer domain semantics such as human approval, requirement finalization,
  score existence, or research sufficiency merely because a record event occurred.

## Inventory and safe core boundary

### Common trigger mechanics safe in core

Core may safely own deterministic matching and bounded source selection for:

- `record-created`;
- `record-version-created`;
- `relationship-created`;
- `relationship-retired`;
- declared logical-type filters;
- declared predicate filters for relationship events;
- namespace equality checks;
- exact source-reference validation and deduplication;
- `maxTargetsPerSourceChange` and batch bounds; and
- stable event/source idempotency-key construction.

Important lifecycle fact: version 1 emits `record-created` only; later record versions emit
`record-version-created` only. Core must not synthesize both events for one write. A definition
that needs both initial and later versions must declare both events.

### Common structural readiness mechanics safe in core

Core may safely expose reusable gates that do not decide domain meaning:

- exact target reference is present and structurally valid;
- exact target record resolves;
- resolved logical type matches the declared target type;
- target/provider ID and version match;
- declared exact input references resolve;
- target namespace and all exact input namespaces satisfy the declared scope policy;
- current-target/freshness checks required by the definition are satisfied; and
- deterministic input digest, policy identity, evaluator identity, reasons, priority, and
  tie-breaker envelopes are complete.

These gates may produce `unverifiable`, `stale`, or `blocked` structural decisions. They must
not produce semantic `auto-dispatch` without a domain provider decision.

### Readiness that must remain module-owned

The trusted module remains responsible for:

- whether a habit needs a score;
- whether an SDLC work item is approved, authorized, or ready;
- whether a human answer is required;
- whether a review packet is valid and eligible;
- domain policy, dependency meaning, outcome interpretation, and domain reason codes; and
- which exact inputs are required for its semantic decision.

The core pipeline may require a module decision before queueing, but must not replace it.

## Scope

B0058 will:

- extract common event matching/source selection into domain-neutral core services;
- define reusable structural readiness gates and a generic decision composition boundary;
- preserve module-owned semantic `WorkflowReadinessProvider` behavior;
- define a versioned, closed YAML AgentWork policy format;
- verify YAML provenance, source integrity, schema validity, bounds, and compatibility with
  trusted executable components;
- support safe selection of trigger events, logical types, predicates, bounds, freshness,
  scheduling, bootstrap/namespace scope metadata, profile identity, task/output schema
  references, and reviewed file references; and
- migrate one synthetic module and existing SDLC definitions as compatibility proofs.

## YAML boundary

The implementation must choose and document one repository-supported YAML source boundary,
preferably a module-owned sidecar such as:

```text
modules/<moduleId>/agent-work/<definition-name>.yaml
```

The trusted module entrypoint must declare the sidecar as a verified artifact. Core may parse
and validate the closed data, but YAML may reference only stable component IDs and verified
artifact paths. It may not select arbitrary JavaScript, shell commands, database access,
credentials, or untrusted external URLs.

The normalized configuration must include at least:

```yaml
apiVersion: 1
definitionId: example.definition
definitionVersion: 1.0.0
profile:
  profileId: example.profile@1
  declarationVersion: 1
triggers:
  recordEvents:
    - record-created
    - record-version-created
  relationshipEvents: []
  logicalTypes:
    - example-record
  predicates: []
targets:
  logicalTypes:
    - example-record
  requireExactVersion: true
  maxTargetsPerSourceChange: 1
readiness:
  structuralGates:
    - exact-target
    - target-type
    - exact-inputs
  semanticProvider:
    providerId: example.readiness
    providerVersion: 1.0.0
freshness:
  mode: current-target-required
  recheckAt:
    - queue-admission
    - claim
    - context
    - materialization
scheduling:
  priorityClass: background
bounds:
  maxBatchSize: 20
  maxContextBytes: 32000
output:
  outputContractId: example.output.v1
  resultSchemaArtifact: schemas/example-output.schema.json
```

The exact schema and field names are implementation-owned within this contract, but the
result must be closed, versioned, digest-bound, and backward-compatible with existing admitted
definitions during migration. YAML is configuration, not a new executable module surface.

## Explicit non-goals

- No habits scoring definition, score materializer, score command, or habit schema change.
- No generic semantic `auto-dispatch` rule based only on record-created/version-created.
- No SDLC-specific branch in `src/core/`.
- No replacement of trusted providers by YAML expressions, templates, scripts, or arbitrary
  callbacks.
- No namespace pull implementation; B0059 owns configured/all namespace execution.
- No LLM provider integration; B0057 owns `ILlmProvider` execution.
- No change to existing record journal event semantics.

## Dependencies and sequencing

- Existing AgentWork admission/discovery under `src/core/agentWork/`.
- Existing readiness contracts/services under `src/core/workflow/`.
- Existing SDLC readiness providers under `modules/sdlc/src/`.
- B0056 generic contract migration must be reconciled before changing shared Workflow DTOs.
- B0057 is independent at the provider transport layer but must consume this step's stable
  schema/component provenance if both are active.
- B0059 consumes the namespace/bootstrap fields selected here.
- Habits AgentWork remains deferred until B0057, B0058, B0059, and their gates are proven.

## Ordered implementation steps

1. `B0058-01-trigger-matching-and-source-selection.md` — common event matching, source
   extraction, deduplication, and trigger tests.
2. `B0058-02-structural-readiness-gates.md` — reusable core structural gates and semantic
   provider composition without domain branches.
3. `B0058-03-yaml-definition-policy.md` — closed YAML schema, trusted loading, digests, and
   admission compatibility.
4. `B0058-04-sdlc-compatibility-and-gate.md` — migrate/verify representative providers and
   complete fresh database/static/security evidence.

## Completion gate

B0058 is complete only when common event/structural mechanics are generic and tested, YAML
selection is trusted and closed, SDLC behavior remains module-owned, provider decisions retain
semantic authority, migrations preserve exact provenance/idempotency, and all required evidence
is recorded. No habits implementation may be claimed.

## Current status

B0058 is designed only. No runtime implementation or YAML configuration support is claimed.
