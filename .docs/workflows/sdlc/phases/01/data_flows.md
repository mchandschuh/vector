# Phase 1 Data Flows

## 1. Module-aware CLI startup

```text
resolve local config and trusted module roots
  → construct storage / run migrations
  → query active installed_modules across all namespaces
  → load and verify deduplicated module sources
  → register module-provided commands, schemas, definitions, validators, and audit providers
  → construct yargs command registry
  → dispatch command with module-aware VdbCommandContext
```

If a required active module cannot load, governed commands fail closed. `module
diagnose` must still expose enough bootstrap functionality to report the failure.

Before import, startup groups active installations by module ID and compares their
complete [runtime identities](./interfaces.md#module-runtime-identity-and-conflict-policy).
For a group with multiple identities it imports none of them, emits a deterministic
`MODULE_CONFLICT` diagnostic, and does not let database row/read order choose a
version. Only operations governed by that module fail closed.

## 2. Module installation / upgrade

```text
module install <id>
  → find candidate in trusted bootstrap registry/source
  → validate API, identity, version, entrypoint, integrity
  → BEGIN
      register or upgrade each module schema
      register/update relationship-type-definition records
      update active_relationship_definitions
      create/update installed_modules and module-installation record
      run install-time validators
    COMMIT
  → return installed/upgraded/unchanged items and policy provenance
```

The same verified runtime identity is idempotent. A changed version, source,
entrypoint, or integrity identity is an explicit upgrade, never an implicit startup
side effect. Phase 1 forbids a partial active rollout: the installer either rejects a
candidate that differs from any other active installation of that module ID, or
performs an explicit **aligned upgrade** across all active namespaces in one
transaction. The same all-or-nothing process applies to rollback to a previously
recorded verified identity.

## 3. Generic or SDLC direct relationship creation

```text
parse → resolve source/target logical record and current record version
  → resolve definition (predicate → namespace default → core default)
  → preflight endpoint/category checks
  → BEGIN
      write candidate relationship with logical/version/policy provenance
      query transaction-visible graph for cardinality/cycle checks
      execute core validator then applicable module validators
      if errors: throw → ROLLBACK
    COMMIT
  → return relationship plus resolved definition and warnings
```

### Fresh database / candidate selection

```text
vector init on zero installed_modules rows
  → migrations + fixed core schemas + protected core default policy
  → no domain module rows, imports, or domain command registration

vector module candidate list
  → read normalized operator configuration
  → sort/validate declared candidate descriptors
  → report declared choices only (no filesystem/package probe or import)

vector module install <id>
  → select exactly one declared descriptor by stable module ID
  → verify/hash/import that one candidate against trust policy
  → atomically persist schemas, definitions, and active installation
  → candidate becomes executable only in the next normal persisted-runtime startup
```

Candidate declaration is never an activation source. Startup continues to read only
`installed_modules.status = 'active'`; it does not enumerate candidates, import a
candidate merely to make its commands visible, or infer candidates from repository
directories. This keeps an empty database useful while preserving opt-in activation.

A module-provided relationship facade and `vector relate` share this flow. The SDLC
facade supplies ergonomic syntax only; it has no alternate persistence path. Core
routing is built from loaded command contributions, not a hard-coded `sdlc` family.

## 4. Audit

```text
select namespace and loaded applicable modules
  → run read-only core checks and module DomainValidator audit rules
  → aggregate violations by rule/severity/affected refs
  → return report; --strict exits non-zero if errors are present
```

## 5. Dry-run mutation planning

```text
parse and normalize command input
  → resolve namespace, trusted module/source, schemas, definitions, and current refs
  → construct deterministic proposed mutation / install transition in memory
  → run the same read-only validation and compatibility logic
  → return a sorted mutation plan with warnings and provenance
  → do not open a write transaction or invoke any durable/external side effect
```

The real command repeats authoritative validation within its write transaction. See
[dry-run protocol](./commands.md#dry-run-protocol) for result shape and coverage.

## 6. Rollback proof flow

Every write rejection test performs: attempt mutation → receive structured error →
query records/relationships/projections → verify candidate state is absent and prior
state unchanged.
