# Phase 04 Command Contracts — Namespace-Qualified Resolution and Cross-Namespace Relationships

## Reconciliation against current source

This step (P4-06) reconciles command grammar against:

- The public-façade rule in
  [`phases/03/interfaces.md#public-façade-rule`](../03/interfaces.md#public-façade-rule):
  `VdbCommandContext` exposes only generic façades; module commands compose results
  from those façades and never receive `StorageProviderTx`, a repository, or a
  `*InTransaction` method. This step adds exactly one new generic façade,
  `crossNamespaceAssertions: CrossNamespaceAssertionCoordinator`, to
  `VdbCommandContext`/`ContextFactory`, matching the existing pattern used by
  `assertions`, `mutationPlans`, and `relationshipMutations`.
- The generic CLI routing precedent in
  [`phases/03/todo.md` (P3-16)](../03/todo.md): commands are thin adapters over a
  core façade; routing, help, JSON/human output, command files, dry runs, and stable
  error mapping are added without touching unrelated command files.
- The dry-run protocol defined once in
  [`phases/01/commands.md#dry-run-protocol`](../01/commands.md#dry-run-protocol):
  pure planning only — no write-repository call, no ID reservation, no clock value in
  the plan. This step reuses that exact protocol; it does not redefine dry-run
  semantics.
- P4-02's `QualifiedLogicalRef`/`resolveCrossNamespaceEndpoint`/
  `CrossNamespaceAuthorizationPolicy`/`DenyAllCrossNamespacePolicy` contracts
  (`src/core/relationships/crossNamespacePolicy.ts`) and P4-04's
  `CrossNamespaceAssertionCoordinator` write path
  (`src/core/assertions/CrossNamespaceAssertionCoordinator.ts`), neither of which was
  wired into any CLI command or `VdbCommandContext` field before this step (per
  `interfaces.md`'s own "Public façade rule": "None of the above is exposed as a
  `VdbCommandContext` façade in this step... P4-06 wires CLI routing").

## New command surface

| Command | Kind | Core façade used |
| --- | --- | --- |
| `vector resolve <namespace> <logical-id> [--version-id <id>]` | Read-only resolution | `resolveCrossNamespaceEndpoint` (shape validation) + `context.records.get`/`getHistory` (public record read) |
| `vector relationship cross-namespace create --predicate <p> --category <logical\|evidentiary> --source-namespace <ns> --source-id <id> --target-namespace <ns> --target-id <id> [--reason <r>] [--confidence <0..1>]` | Mutation | `context.crossNamespaceAssertions.create` (new `VdbCommandContext` façade wrapping `CrossNamespaceAssertionCoordinator`) |

Both commands support `--json`, `--dry-run`, `--namespace` (global, unused by these
commands since every reference is already explicitly namespace-qualified), and
`--command-file` (`supportsCommandFile: true`), matching every other generic command's
contract.

`resolve` never accepts a bare local ID: its grammar requires an explicit `namespace`
positional, so every invocation already names a `QualifiedLogicalRef`; the command
still calls `resolveCrossNamespaceEndpoint` for uniform shape validation (rejecting an
empty namespace/logicalId) before any record read, matching P4-02's "core never infers
a namespace from context" invariant.

`relationship cross-namespace create` is a **new, dedicated command** — it does not
modify `relate`'s existing grammar or behavior. This preserves `relate`'s legacy
same-namespace contract unchanged and keeps the cross-namespace write path,
which is always an assertion never a same-namespace-style direct edge (P4-D3), on its
own explicit surface. `relate` and `relationship definition install` remain
byte-for-byte unchanged.

## Legacy-compatibility matrix

Every existing command file is unmodified by this step; only two new files are added
(`src/commands/resolve.command.ts`,
`src/commands/relationship/cross-namespace-create.command.ts`) plus additive-only
changes to `VdbCommandContext`/`ContextFactory` (new optional-to-callers field) and
`VdbErrorCode` (two new codes appended, no existing code renumbered/removed). The
following unoptioned legacy commands were verified unaffected by a fresh-process
audit (`scripts/test/command_introspection_test.js`, steps `H4`/`H5`/`B5`):

| Legacy command | Verified unaffected behavior |
| --- | --- |
| `vector add --help` | Identical help text; `--type` still required |
| `vector relate --help` | Identical help text; `--category` still documented |
| `vector namespace list --json` | Still returns `{ namespaces: [...] }` |
| `vector relationship definition install --help` | Identical help text (sibling family under `relationship`, unaffected by the new `relationship cross-namespace create` sibling) |
| `vector command module list --json` | Unchanged capability listing; the two new commands appear as ordinary `builtin` entries with `hasInputSchema: true`, no special-casing |
| Every other pre-existing command (`get`, `update`, `delete`, `list`, `search`, `history`, `restore`, `explain`, `relationships`, `lineage`, `schema *`, `namespace *`, `module *`, `temporal *`, `command *`) | No source file touched; routing/help/behavior identical |

## Error contract additions

Two stable public error codes are added to `VdbErrorCode` (`src/core/contracts/ErrorMapper.ts`):

| Code | Raised by | Meaning |
| --- | --- | --- |
| `CROSS_NAMESPACE_ENDPOINT_INVALID` | `resolveCrossNamespaceEndpoint` (via `resolve` command) | A bare local ID or otherwise malformed candidate was supplied as a cross-namespace endpoint. |
| `CROSS_NAMESPACE_ASSERTION_REJECTED` | `CrossNamespaceAssertionCoordinator.create` (via `relationship cross-namespace create`) | The pair was rejected by `SAME_NAMESPACE_PAIR`, `CROSS_NAMESPACE_POLICY_DENIED` (expected default outcome today under `DenyAllCrossNamespacePolicy`), or `DEFINITION_DENIES_CROSS_NAMESPACE` — see `details.reasonCode`. |

Both `CrossNamespaceEndpointError` and `CrossNamespaceAssertionRejectedError` already
extend `DomainError` with a `code` field; `DefaultErrorMapper.map` already passes
through any `DomainError` whose `code` is a member of `VdbErrorCode`, so registering
the two codes (plus their `getMessage` entries) is the only core-mapper change
required — no new `instanceof` branch.

## Dry-run behavior

- `resolve --dry-run`: performs shape validation only (`resolveCrossNamespaceEndpoint`)
  and returns a preview DTO with placeholder `recordId`/`version`/`logicalType`
  values; it never calls `context.records.get`.
- `relationship cross-namespace create --dry-run`: returns the standard Phase 01 plan
  envelope (`kind`, `targetNamespace`, `reads`, `validations`, `writes`, `provenance`,
  `warnings`) with two pending `record` reads, two pending validation rule IDs
  (`core.cross-namespace.policy`, `core.cross-namespace.definition-permits`), and one
  pending `assertion` create write; it never calls
  `context.crossNamespaceAssertions.create`.

## Release/deployment manifest ingestion (P4-09)

### Reconciliation against current source

This step (P4-09) reconciles command grammar against:

- The atomic declarative `MutationPlanService` façade
  (`src/core/mutations/MutationPlanService.ts`), wired on
  `VdbCommandContext.mutationPlans` (`ContextFactory.ts:136`). This is the
  same façade `RunAssertionPlanCommands.mjs` and
  `PlanningConvenienceCommands.mjs` already use; P4-09 does not introduce
  a second, bespoke transaction path (per D9 item 4 / P2-D5 /
  [`reconciliation-ledger.md`](./reconciliation-ledger.md)).
- The closed-input, `supportsCommandFile: true` contract defined in
  [`phases/01/commands.md#dry-run-protocol`](../01/commands.md#dry-run-protocol)
  and exercised by every SDLC ingestion / assertion command to date.
  P4-09 reuses the same envelope shape (`--json`/`--dry-run`/`--namespace`/
  `--command-file`) without redefining it.
- The P4-02 `resolveCrossNamespaceEndpoint` shape-validation seam
  (`src/core/relationships/crossNamespacePolicy.ts`) and the existing
  `VdbCommandContext.relationshipDefinitionResolver` predicate-existence
  check used by `SharedLibraryImpactCommands.mjs:93–101`. P4-09 reuses
  both seams; it does not reimplement them.

### New command surface

| Command | Kind | Core façade used |
| --- | --- | --- |
| `sdlc release-deployment ingest --input <manifest-json>` (also reachable via `--command-file`) | Mutation (atomic declarative plan) | `context.mutationPlans.execute(plan)` (existing `VdbCommandContext.mutationPlans` field, wired in `ContextFactory.ts:136`) |

The command supports `--json`, `--dry-run`, `--namespace` (global),
`--command-file` (`supportsCommandFile: true`), matching every other
generic command's contract.

The command is added through the existing `vdbDomainModule.createCommands`
factory chain (`modules/sdlc/index.mjs`); exactly one additive import +
spread. No edits to `src/core/cli/`, no additions to `VdbCommandContext` /
`ContextFactory`, no new `VdbErrorCode`, no new migration, no new `src/core/`
file.

### Legacy-compatibility matrix

Every existing command file is unmodified by this step; only the four new
files under `modules/sdlc/src/`
(`ReleaseDeploymentManifestParser.mjs`,
`ReleaseDeploymentManifestValidator.mjs`,
`ReleaseDeploymentMutationPlanBuilder.mjs`,
`ReleaseDeploymentIngestionCommands.mjs`) plus additive-only changes to
`modules/sdlc/index.mjs` (one import + one spread). No `src/core/` edits.
The existing P4-06 legacy-compatibility matrix remains accurate; this step
adds exactly one new sibling under `sdlc release-deployment ingest`.

### Error contract additions (module-local reason codes)

Four module reason codes flow through `details.reasonCode` on the generic
`MUTATION_PLAN_INVALID` / `MUTATION_PLAN_CONFLICT` envelopes (per the P4-08
`ImpactQueryInputError` precedent — module-local error class, not added
to `VdbErrorCode`):

| Reason code | Triggered by |
| --- | --- |
| `RELEASE_MANIFEST_INVALID` | Envelope shape / missing required fields (e.g. missing `manifestId`, missing `release`, missing `release.payload.version`, duplicate `logicalId` across `release` / `deployments[]` / `contains[]`, secret-bearing text). |
| `RELEASE_MANIFEST_REFERENCE_UNRESOLVED` | A `{namespace, logicalId}` ref is malformed, or `resolveCrossNamespaceEndpoint` rejects a bare `string` ref (same-namespace shorthand only — P4-D1). |
| `RELEASE_MANIFEST_PREDICATE_UNDEFINED` | A predicate name not in the SDLC relationship catalog (i.e. not resolvable through `context.relationshipDefinitionResolver.resolve(...)`). |
| `RELEASE_MANIFEST_IDENTITY_CONFLICT` | A `MUTATION_PLAN_CONFLICT` from core, remapped to the manifest's `manifestId`. The conflict's `planFingerprint` is preserved in the error envelope. |

### Dry-run behavior

- `sdlc release-deployment ingest --dry-run`: performs envelope parse,
  reference shape validation, predicate-existence validation, and plan
  construction only. Returns
  `{ status: 'planned', dryRun: true, persisted: false, manifestId,
  operationCount, aliasRefs: <operations[].ref>, planFingerprint }`. It
  never calls `context.mutationPlans.execute`.
- `sdlc release-deployment ingest --json`: returns the structured envelope
  verbatim on success, or the error envelope
  (`{ success: false, action: 'sdlc release-deployment ingest', error: {
  code: 'MUTATION_PLAN_INVALID' | 'MUTATION_PLAN_CONFLICT', message,
  details: { reasonCode, manifestId, issues? } } }`) on failure.
