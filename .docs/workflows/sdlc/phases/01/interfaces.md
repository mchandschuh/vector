# Phase 1 Interfaces and Service Collaboration

## Existing extension seam

## Stable DTO and ID rules

All durable IDs are protocol values, not human-facing labels. They use the stable
identifier grammar `^[a-z][a-zA-Z0-9]*(?:[._-][a-zA-Z0-9]+)*$`; paths, whitespace,
and display text are invalid. Module IDs are the stricter lowercase dotted/kebab-case grammar
`^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$`. Predicate keys use the stable identifier grammar
so existing camelCase predicates remain compatible. Audit rule IDs are owner-qualified
dotted identifiers (for example `core.module.availability`).

| DTO/value | Durable identity | Explicitly not identity |
| --- | --- | --- |
| Core or module schema definition | immutable `logicalId` | title, JSON artifact path, target-type display text |
| Installed-module record | immutable record logical ID; active projection `(namespace, moduleId)` | source path/package locator, entrypoint, display description |
| Relationship definition | immutable definition `logicalId`; revision is separately versioned | predicate label, artifact path, module description |
| Domain module | author-assigned immutable `moduleId` | directory name, package name, `describe` value |
| Relationship predicate | owner-assigned immutable predicate key | inverse/display label |
| Active-definition projection | `(namespace, definitionLogicalId)` | policy JSON, watermark, definition artifact path |
| Audit finding/rule | owner-qualified `ruleId` | human message, check title, test filename |

`sourceLocation`, `canonicalSourceLocation`, `entrypoint`, integrity, titles, and
descriptions remain provenance or presentation fields. They may change only through
the explicit installation/definition lifecycle and never become foreign keys, cache
keys, or durable identity derivations. Projection-key helpers serialize only these
durable tuples; they do not replace database constraints.

`VdbCommandModule` remains the CLI-level unit. A domain module aggregates command
modules plus policy assets; it does not replace `VdbCommandModule`.

```ts
export interface VdbDomainModule {
  readonly apiVersion: 1;
  readonly id: string;
  readonly version: string;
  readonly describe: string;
  readonly commands: readonly VdbCommandModule[];
  readonly schemas: readonly ModuleSchemaDefinition[];
  readonly relationshipDefinitions: readonly RelationshipTypeDefinition[];
  readonly validators?: readonly DomainValidator[];
}
```

`ModuleSchemaDefinition` mirrors the existing `DefaultSchemaDefinition`, but adds
module ownership/version provenance. A module must not write directly through SQL;
its commands call core services through `VdbCommandContext`.

## Module runtime services

```ts
export interface ModuleRegistry {
  get(id: string): VdbDomainModule | undefined;
  getAll(): readonly VdbDomainModule[];
  register(module: VdbDomainModule, source: LoadedModuleSource): void;
}

export interface ModuleLoader {
  loadBootstrap(config: VdbResolvedConfig): Promise<readonly LoadedModule[]>;
  loadInstalled(installs: readonly InstalledModule): Promise<readonly LoadedModule[]>;
}

export interface ModuleInstallationService {
  list(namespace?: string): Promise<InstalledModule[]>;
  install(input: InstallModuleInput): Promise<InstallModuleResult>;
  validate(input: ValidateModuleInput): Promise<ModuleValidationReport>;
  diagnose(namespace?: string): Promise<ModuleDiagnostic[]>;
}
```

`LoadedModuleSource` includes source kind/location, resolved entrypoint, integrity
identity, and whether the source was bootstrap-configured or persisted.

### Trusted module runtime configuration

`VdbResolvedConfig.modules` is the process-level allow policy supplied to the future
trusted source verifier:

```ts
interface ModuleRuntimeConfig {
  readonly trustedLocalRoots: readonly string[];
  readonly allowPackageResolution: boolean;
  readonly requiredIntegrity: boolean;
  /** Declarative, non-active installation choices offered by the operator. */
  readonly bootstrapCandidates: readonly BootstrapModuleCandidate[];
}
```

It defaults to `{ trustedLocalRoots: [], allowPackageResolution: false,
requiredIntegrity: true }`: no local source or package is authorized merely because
it appears in a database row. Operators configure the policy in a `modules` config
object or with `VDB_MODULE_TRUSTED_LOCAL_ROOTS` (OS-delimiter-separated),
`VDB_MODULE_ALLOW_PACKAGE_RESOLUTION`, and `VDB_MODULE_REQUIRED_INTEGRITY`.
Environment booleans must be exactly `true` or `false`.

Resolution retains the normal precedence—defaults, config file, environment, then CLI
input. Local roots resolve relative to invocation `cwd`, reject empty/NUL/URL-shaped
values, then normalize, deduplicate, and sort. Runtime verification subsequently calls
`realpath` for filesystem existence and containment checks. Database `sourceLocation`
and `entrypoint` are provenance inputs to that verifier, never authorization grants.

### Trusted source verification and import

`NodeModuleSourceVerifier` is the domain-neutral Node implementation of the trust
boundary. For local paths it canonicalizes both configured roots and source directories
with `realpath`, then requires boundary-safe containment; string-prefix matches are not
accepted. Entrypoints are required relative `.js`, `.mjs`, or `.cjs` files with no
URL syntax, absolute form, query/hash, or traversal segment. Their canonical paths must
remain inside both the verified module root and its trusted root. Any symlink in the
module tree causes rejection before integrity calculation/import.

For packages, `allowPackageResolution` must be true and `sourceLocation` must be a
bare `name` or `@scope/name`, never a subpath, URL, or resolver expression. Resolution
uses only the operator-controlled config `cwd`; it resolves the package manifest and
then applies the same required-relative-entrypoint and containment rules. Package
dependencies are not part of the package release integrity boundary.

### Fresh-database bootstrap candidates

A fresh database has no `installed_modules` rows, but it still has a complete core
bootstrap path: `vector init` migrates, installs the fixed trusted core schemas, and
seeds the protected core default relationship definition. It creates **no** domain
module installation row. Domain modules become discoverable through an explicit,
operator-owned configuration list, not through a database scan, directory walk,
package search, or a built-in `modules/sdlc` special case.

```ts
interface BootstrapModuleCandidate {
  readonly moduleId: string;
  readonly moduleVersion?: string;
  readonly sourceKind: 'local-path' | 'package';
  readonly sourceLocation: string;
  readonly entrypoint?: string;
  readonly sourceIntegrity?: string;
}
```

`modules.bootstrapCandidates` is normalized with the same precedence and strictness as
the module trust policy. Candidate module IDs are stable IDs, must be unique after
sorting by `moduleId`, and `core` is not a candidate. A candidate is an **intent to
offer an installation choice**, not an installation, loaded module, source
authorization, or permission grant. Its source must still pass the configured trusted
root/package and integrity policy; source location, entrypoint, and display metadata
remain non-identity provenance. Enumeration validates only the configuration shape and
returns a deterministic DTO with `candidateState: 'declared'`; it never calls
`realpath`, resolves a package, hashes a tree, imports JavaScript, adds a command to
the registry, or writes a row.

The core-only `module candidate list` command is available on an empty database and
returns sorted declared candidate IDs, declared version/source kind, and opaque
availability state. It must not expose filesystem roots/locations in ordinary output.
`module install <moduleId>` selects exactly one declared candidate when no active
runtime module already has that ID, verifies and imports only that selected candidate,
then installs its schemas/definitions/installation record atomically. The installer
returns `activation: 'next-startup'`; successful installation is the sole transition
from declared candidate to persisted active installation. The next normal process
startup discovers that row and applies the normal trusted persisted-runtime loading
path. A failed verification/import or transaction leaves no installation row and no
partially activated command. Existing active identities use only the explicit aligned
upgrade/rollback path; candidate enumeration never selects a runtime winner.

The verifier hashes all regular non-`.git` files in the verified module/package root in
sorted POSIX-relative order, including length-delimited path and bytes, returning a
`sha256:<lowercase-hex>` identity. A supplied digest must match before import; policy
normally requires it, while an explicit optional-integrity policy still records the
calculated digest. `NodeModuleLoader` imports only the verified canonical entrypoint
(digest-keyed to avoid stale ESM cache reuse), then requires one `vdbDomainModule`
export whose ID/version and contribution ownership match the verified identity.
Persisted-install discovery, registry composition, and transactional installation are
still separate tasks.

### Implemented contract package

The domain-neutral public contract surface now lives in `src/core/modules/` and is
re-exported through `src/core/contracts/index.ts`. It contains `VdbDomainModule`,
`ModuleSchemaDefinition`, generic validator/audit extension slots, source/status and
runtime-identity DTOs, `ModuleSourceVerifier`, `ModuleLoader`, `ModuleRegistry`, and
`ModuleInstallationService` interfaces. `InMemoryModuleRegistry` is intentionally the
only implementation in this slice: persisted identity dedupe happens before loading,
then each loaded module ID may be registered exactly once. It returns module IDs
deterministically sorted and rejects a duplicate loaded ID, conflicting identity, or
module/source ID mismatch without replacing the active entry. Trusted path
resolution and executable import are implemented separately; persisted installation
storage and CLI startup composition remain separate implementation tasks.

## Module runtime identity and conflict policy

Phase 1 has exactly one process-wide executable implementation for a module ID. Its
canonical runtime identity is:

```ts
interface RuntimeModuleIdentity {
  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly sourceKind: 'local-path' | 'package';
  readonly canonicalSourceLocation: string;
  readonly entrypoint: string;
  readonly sourceIntegrity?: string;
  readonly apiVersion: 1;
}
```

All `active` persisted installations of one `moduleId` must have the same complete
identity. Identical identities across namespaces deduplicate to one loaded module;
different versions, source locations, entrypoints, integrity identities, or API
versions are a conflict. Disabled, unavailable, and historical installation rows do
not participate in that active identity set.

The registry never selects a winner by load order, semver ordering, or namespace. On
conflict it registers **no** implementation for that module ID and returns a stable,
namespace-sorted diagnostic containing all fingerprints and field-level differences.
The core exposes `MODULE_CONFLICT` distinctly from a source/integrity failure.
Governed operations fail closed; emergency diagnostics and unrelated modules remain
available. Multi-version module runtimes and per-namespace executable routing are
deferred beyond Phase 1.

## Registry collision contract

`RegistryCollisionError` maps to `REGISTRY_COLLISION` and contains only a collision
kind, stable key, optional namespace, stable incumbent/candidate provenance, policy,
and repair hint. It intentionally excludes filesystem paths and mutable display names.
Runtime startup validates all module commands before populating either registry: module
commands cannot duplicate a core full command, use a core first-token family, or
duplicate another module command. Modules and commands are compared in stable module-ID
and command-name order, so rejection provenance never depends on loader order.

An active relationship-definition selector is `(namespace, predicate)` or
`(namespace, default)`. A versioned revision is permitted only when it keeps both the
definition logical ID and owner module ID. Before changing an immutable history record
or active projection, installation transaction-locks the selector and rejects a new
logical ID or owner as `predicate-definition`. The `DefinitionOwnershipPolicy` seam
exists for a later explicit, narrow handoff rule; the Phase 1 default denies every
transfer and commands expose no bypass.

## Command-module introspection boundary

`command module list` reports command-module capabilities and source (`builtin` or
standalone `custom`) from the process command registry. A command that is contributed
by a successfully verified process domain module additionally exposes only
`domainModule: { moduleId, moduleVersion, loadState: 'loaded' }`; both values are
stable manifest identity, not source path or display text. The top-level runtime
summary reports `active` versus `startup-failed`, loaded domain-module count, and the
safe startup-failure envelope where applicable. It does not query or report persisted
installation rows, namespaces, or installed/uninstalled state: `module list` owns
that separate persistence-facing operator view.

## Relationship governance contracts

```ts
export interface EndpointTypeRule {
  /** Omitted means every logical type is allowed. */
  readonly allowedLogicalTypes?: readonly string[];
}

export interface RelationshipTypeDefinition {
  readonly logicalId: string;
  readonly predicate?: string; // absent only for a default rule
  readonly isDefault?: boolean;
  readonly category?: RelationshipCategory;
  /** Opaque module-owned meaning label; never a core lifecycle/authority enum. */
  readonly semanticFamily?: string;
  readonly source?: EndpointTypeRule;
  readonly target?: EndpointTypeRule;
  readonly inversePredicate?: string;
  readonly cardinality?: CardinalityRule;
  readonly acyclic?: boolean;
  readonly required?: RequiredRelationshipRule;
  readonly storageMode?: 'direct' | 'asserted' | 'materialized';
  readonly crossNamespace?: 'allow' | 'deny' | 'inherit';
  readonly carryPolicy?: CarryPolicy;
}

export interface RelationshipDefinitionResolver {
  resolve(input: ResolveRelationshipDefinitionInput): Promise<ResolvedRelationshipDefinition>;
}

export interface RelationshipContractValidator {
  validateCreate(input: ValidatedRelationshipInput,
                 context: DomainValidationTransaction): Promise<DomainViolation[]>;
}
```

The core default definition has no endpoint allow-lists or other controls. Omission
means **no validation**, not “reject”. Module definitions only constrain their named
predicates.

### Two-axis relationship classification

`category` is the small persisted **core lifecycle/authority axis** and remains
exactly `logical | evidentiary | lineage`. It determines generic storage and safety
behavior, not domain meaning: `lineage` is system-managed immutable version provenance
and cannot be authored by public or module commands. `logical` and `evidentiary` retain
their existing direct-edge semantics until later assertion lifecycle work.

`semanticFamily` is a separate, optional, opaque **module-owned meaning axis** on a
relationship definition. Examples include `sdlc.structural`, `sdlc.dependency`,
`sdlc.constraint`, `sdlc.validation`, and `sdlc.implementation`. Core validates only
its identifier shape and carries it as definition provenance; it must not enumerate,
branch on, or infer a module's family. A family never grants permission to write a
`lineage` relationship or changes a definition's declared category.

### Protected `revisionOf` lineage policy

`revisionOf` is the sole Phase 1 canonical predicate for immediate record-version
ancestry. It is core-owned (`moduleId: core`), `category: lineage`, materialized,
acyclic, same-namespace, and system-managed. Its canonical direction is **newer
immutable record version → immediate predecessor immutable record version**, where
both endpoints belong to the same logical record. Its inverse label, `hasRevision`,
is a read projection only. `VdbDomainModule` definitions and public commands cannot
register, override, author, delete, or repurpose either predicate.

## Transaction-aware validation contracts

```ts
export interface DomainValidationTransaction {
  readonly tx: StorageProviderTx;
  getRecord(ref: QualifiedRecordRef): Promise<RecordVersion | null>;
  listRelationships(query: RelationshipQuery): Promise<Relationship[]>;
  listAssertions(query: AssertionQuery): Promise<RelationshipAssertion[]>;
}

export interface DomainValidator {
  readonly id: string;
  readonly moduleId: string;
  validateMutation(context: DomainValidationTransaction,
                   mutation: ProposedMutation): Promise<DomainViolation[]>;
}

export interface DomainViolation {
  readonly severity: 'error' | 'warning';
  readonly code: string;
  readonly message: string;
  readonly details?: Record<string, unknown>;
}
```

`RecordService` and `RelationshipService` require transaction-aware internal methods
or repositories. Public service methods remain convenient façades that open a
transaction; compound operations pass one unit of work throughout. Validators never
open another transaction and never mutate state.

### Public façade and internal transaction boundary

The following boundary is normative for core commands and domain modules.

| Layer | Supported public API | Internal-only API | Unit-of-work rule |
| --- | --- | --- | --- |
| CLI command or domain-module command | `VdbCommandContext` and public service façades | SQL, PostgreSQL repositories, `StorageProviderTx`, `*InTransaction` methods | Never opens or receives a database transaction. |
| Core service | Lifecycle façade methods such as `create`, `update`, `delete`, `restore`, and `install` | Transaction-aware methods and persistence mappers | A standalone façade may open one unit of work. |
| Compound-write coordinator | Its named public façade (for example `RelationshipMutationCoordinator.create`) | Candidate persistence, repository construction, transaction-aware helper calls | Opens one unit of work and passes that exact transaction to every participating internal operation. |
| Validator | Read-only `DomainValidationTransaction` passed by its runner | Root storage provider, SQL/repositories, write services | Never opens a transaction and never mutates state. |

`StorageProvider.withTransaction()` and `StorageProviderTx` are core orchestration
mechanisms, not module-extension APIs. A transaction-aware method is marked
`@internal`; it may be called only by a core compound write that already owns the
transaction. It must not call a public façade that opens another transaction.

Correct composition keeps record, relationship, definition, and installation changes
within one callback:

```ts
await storage.withTransaction(async (tx) => {
  await definitions.installInTransaction(tx, definitionInput);
  await relationships.createInTransaction(tx, relationshipInput, namespace);
});
```

Incorrect composition invokes public façades from a transaction callback, causing
independent/nested transaction boundaries and possible partial state:

```ts
await storage.withTransaction(async () => {
  await definitions.install(definitionInput); // prohibited: opens another unit of work
});
```

Commands and domain modules must never import `postgresRepositories`,
`src/core/storage/postgres`, or direct SQL clients. They call only context-provided
façades. Core may expose transaction-aware types where needed for its own source
composition, but they are not stable third-party/module contracts. The later
transaction-aware unit-of-work implementation task owns converting all relevant
lifecycle services to this internal composition model.

## Context and startup ownership

`ContextFactory` adds `modules`, `moduleInstallations`, `relationshipDefinitions`,
`relationshipContracts`, and `domainValidation`. CLI startup must resolve config,
open/migrate storage, load persisted required modules, build registries, then expose
commands. This reverses the current “discover commands before context exists” path;
the bootstrap CLI must therefore construct module-aware command availability before
yargs dispatch.

`startCliRuntime` owns this process-wide sequence: it resolves configuration once,
creates one shared context/storage provider, migrates, reads active installations across
namespaces, verifies/imports their identities, and only then exposes the merged core and
module command registry to yargs. Individual command adapters borrow this shared context
and never close it; the startup owner closes it exactly once after dispatch or any setup
failure. A failing active module prevents its commands from being routed.

## SDLC module boundary

`modules/sdlc/` contributes schemas, predicate definitions, validators, and facade
commands. It does not define core records such as `relationship-assertion` or
`relationship-type-definition`. Its Phase 1 validator checks only direct SDLC rules;
evidence and temporal rules are added later.

This location is illustrative for the repository's reference module, not a core
runtime requirement. A third-party or future first-party module is discovered through
the same trusted source/manifest interface; core neither imports this path nor has an
SDLC-specific registry branch.
