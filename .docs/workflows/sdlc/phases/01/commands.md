# Phase 1 Command Contracts

All commands retain global `--namespace`, `--json`, `--dry-run`, and command-file
behavior. Results use the standard Vector formatter envelope.

## Dry-run protocol

Phase 1 uses **pure planning**, not a rollback transaction. A command with
`--dry-run` executes normalized-input parsing, command-schema validation, namespace
and trusted-module/source resolution, existing-state reads, definition/schema
validation, and all deterministic policy/compatibility checks. It does not call a
write repository/service method, begin a write transaction, reserve IDs, emit
notifications, invoke embeddings/network effects, alter projections, or mutate
database state.

Every mutating command returns the usual success envelope with a stable plan:

```json
{
  "success": true,
  "action": "relate",
  "result": {
    "dryRun": true,
    "plan": {
      "kind": "relationship-create",
      "targetNamespace": "default",
      "reads": [{ "kind": "record", "ref": "default:req-1" }],
      "validations": [{ "ruleId": "core.relationship.endpoint", "outcome": "pass" }],
      "writes": [{ "kind": "relationship", "operation": "create", "identity": { "predicate": "implements" } }],
      "provenance": { "moduleId": "sdlc", "definitionLogicalId": "..." },
      "warnings": []
    }
  }
}
```

`kind`, `targetNamespace`, `reads`, `validations`, `writes`, `provenance`, and
`warnings` are required plan fields; command-specific fields may add detail. Lists
are deterministically sorted and the plan contains no generated durable ID or clock
timestamp. A successful dry run means the plan passed validations against the observed
state, **not** that a later real write is guaranteed to succeed under concurrency.

An invalid request or unavailable/conflicted module fails with the normal failure
envelope and produces no plan. Warnings are returned in the plan exactly as in a real
write. Read-only commands ignore `--dry-run` and return their normal read result.

| Mutation family | Plan obligations |
|---|---|
| `module install` / explicit aligned upgrade or rollback | verified runtime identity; target namespace set; schema/definition/projection/install-record operations; compatibility/conflict checks |
| schema/definition register, restore, or activation | materialized schema/policy identity; active-projection transition; provenance and validation results |
| generic `add`, `update`, `delete`, `restore`, `relate` | resolved records/current versions; candidate record/edge operation; core/module validation findings; no generated ID/version reservation |
| module-provided facades | delegate to the identical core planning service and may add domain presentation fields; never create an alternate plan/write path |

The pure planner shares canonical normalization, resolver, validator, and mutation-plan
builder code with execution. Execution revalidates inside its normal transaction; it
does not consume or trust a dry-run plan as an authorization or concurrency token.

## Relationship category and semantic-family output

The `relate --category` option continues to select only core lifecycle/authority
category (`logical`, `evidentiary`, or protected `lineage`). Module domain grouping is
resolved from the selected relationship definition and returned as
`definition.semanticFamily`; it is not a user-provided replacement category. Existing
relationship output remains grouped by core category so `--include-lineage` retains
its safety meaning. Once generic definition-aware relationship queries exist, they may
offer an optional `--semantic-family <identifier>` filter over resolved/derived policy
provenance; no SDLC-specific query flag is added.

`revisionOf` is not an authorable `relate --type` value. `lineage` and
`relationships --include-lineage` expose core-managed immediate version ancestry using
canonical `revisionOf`/reverse `hasRevision` labels, while preserving a
`lineageResolution` marker for legacy `previous-version` rows. No module command may
offer an alternative lineage mutation route.

## Core `module` family

| CLI | Normalized input | Successful `result` minimum |
|---|---|---|
| `module list` | `{ namespace?, status? }` | `modules[]` with persisted and runtime availability state |
| `module candidate list` | `{}` | sorted configured candidate IDs/declared versions/source kind and `candidateState: "declared"`; no installation/runtime claim |
| `module show <id>` | `{ moduleId, namespace? }` | installation/source/integrity plus exposed commands/schemas/definitions |
| `module install <id>` | `{ moduleId, namespace, source?, version?, entrypoint?, integrity? }` | installation identity; `installed`, `upgraded`, `unchanged` arrays |
| `module validate <id>` | `{ moduleId, namespace }` | API/source/integrity/schema/definition report |
| `module diagnose` | `{ namespace? }` | unavailable/incompatible/duplicate module diagnostics and repair hints |

`module diagnose --json` returns sorted `runtimeIdentities[]`, each with the affected
namespace/install references and field-level difference from the canonical displayed
identity. A conflict is never silently normalized.

`module install` must demand a namespace explicitly or use the resolved global
namespace. It never auto-installs at startup.

`module candidate list` is the fresh-database discovery surface. It reads only
operator configuration and returns no source paths, package-resolver details, manifest
display names, or command contributions. It does not verify or import candidates;
therefore a listed candidate is not evidence that its source remains available or
trusted at installation time. `module install <id>` resolves a declared candidate only
when no runtime-loaded or active installed identity already occupies that stable ID,
performs verification/import immediately before its transaction, and reports
`activation: "next-startup"`. A failed candidate install writes no `installed_modules`
row. `module list` continues to report only persisted installation state.

### Emergency module-runtime recovery

If full persisted-module activation fails with a structured `MODULE_*` error, Vector
does **not** construct a partial normal registry. It permits only exact built-in
`init`, `doctor`, `module list`, and `module diagnose` invocations through a separate
core-only recovery registry. The fallback does not migrate/load/import active modules,
discover custom commands, or execute command files.

`doctor` returns `checks.moduleRuntime` with the stable mapped startup error;
`module list` returns namespace/module-sorted persisted rows plus
`runtime: "startup-failed"` and `startupFailure`; `module diagnose` includes the same
startup diagnostic and repair guidance. A metadata-read problem is returned explicitly
as a diagnostic rather than an empty installation list. All other interactive commands
remain fail-closed with the original error envelope. Recovery command-file execution,
repair mutations, and degraded full help are deferred.

## SDLC family

| CLI | Normalized input | Successful `result` minimum |
|---|---|---|
| `sdlc add <type> <id>` | `{ logicalType, logicalId, title?, content?, payload?, namespace? }` | standard create result; schema/module provenance |
| `sdlc relate <from> <predicate> <to>` | `{ from, predicate, to, reason?, metadata?, namespace? }` | relationship ID; logical/version endpoints; definition provenance; warnings |
| `sdlc audit` | `{ namespace?, rule?, strict?: boolean }` | violations with `severity`, rule, refs, details, totals |

## Generic command integration

`add`, `update`, and `relate` remain public. If an installed schema/definition owns
the requested record type/predicate, the generic command must use the same module
availability, transaction, validation, and output behavior as the SDLC facade.

## Error contract additions

Use the existing standard failure envelope. New error details should be machine
actionable:

```json
{
  "code": "VALIDATION_FAILED",
  "details": {
    "ruleId": "sdlc.decomposes.acyclic",
    "definitionLogicalId": "relationship_definition_sdlc_decomposes",
    "violations": [{ "severity": "error", "code": "RELATIONSHIP_CYCLE" }]
  }
}
```

Module unavailability should map to a dedicated core error code added in Phase 1
(proposed `MODULE_UNAVAILABLE`) rather than disguising the condition as not found.
An incompatible active runtime-identity group maps to `MODULE_CONFLICT`, with
`moduleId`, sorted identities, affected namespaces, and a repair action (“align all
active installations, disable conflicting installations, or run an explicit aligned
upgrade/rollback”).

## Help and command-file requirements

Every command must expose correct nested yargs help and declare normalized
`inputSchema`. `module install`, `module validate`, and all SDLC commands must work
through the generic command-file runner, subject to the same pre-execution schema
validation as existing commands. In a normal startup, the runner receives the exact
process runtime context and registry assembled before interactive dispatch; it derives
only entry-specific namespace, JSON mode, and dry-run values, so module availability,
definition services, and domain validators cannot diverge by invocation path. Every
registered command declares `supportsCommandFile: true`; command-file execution is a
universal runtime capability. Command files do not receive the degraded emergency
runtime and batches remain sequential rather than all-or-nothing.
