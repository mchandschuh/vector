# Module Contract Audit

**Audit command:** `npm run audit:module-contracts`  
**Scope:** the public `src/core/modules/` contract surface and its deterministic
in-memory registry. This is an executable, operator-readable audit; it is not a claim
that Vector can yet discover, import, install, or dispatch a domain module at runtime.

## Expected behavior

A domain module is a domain-neutral contribution bundle: commands, module-owned record
schemas, relationship definitions, optional validators, and optional audit providers.
Consumers import its platform contracts from `src/core/contracts/index.ts`. A verifier
provides a canonical trusted-source identity, a loader returns a `LoadedModule`, and
the process-wide registry either accepts an exact runtime identity or fails closed.

## Audited invariants

| ID | Invariant |
|---|---|
| `module.contract.public-barrel` | A synthetic external-style module imports public contracts through the core contract barrel only. |
| `module.contract.domain-neutral` | A non-SDLC fixture contributes a command, schema, relationship definition, validator, and audit provider without a domain branch in core. |
| `module.contract.fixture-provenance` | Auxiliary schema/policy fixture artifacts exist and match the contribution artifact paths; they are test resources, not discoverable production modules. |
| `module.identity.complete` | Identity comparison includes module ID, version, source kind, canonical source location, entrypoint, integrity (including absent versus empty), and API version. |
| `module.identity.deterministic` | Identity fingerprints are stable independent of object property order. |
| `module.installation.active-only` | Only `active` installations become runtime identities; `disabled` and `unavailable` remain diagnostic state. |
| `module.registry.idempotent` | Exact duplicate identity registration is idempotent and preserves the initially registered object. |
| `module.registry.sorted` | Registry enumeration is module-ID sorted. |
| `module.registry.no-winner-selection` | Version, source, entrypoint, or integrity conflict rejects and leaves the original registration unchanged. |
| `module.registry.source-id-match` | Module ID must match its verified source identity; a mismatch leaves the registry empty. |
| `module.contract.composition` | Typed verifier, loader, registry, and installation-service contracts compose without a filesystem import or storage write. |

## Explicit non-goals and completion ownership

`npm run audit:module-runtime` proves resolved secure defaults/configuration, concrete
trusted-root containment, traversal/symlink rejection, package policy, integrity
checking, verified ESM import/manifest rejection, persisted module reload/routing, and
fresh-process deterministic persisted `MODULE_CONFLICT` rejection before import.

These are intentionally **not audited as implemented**. They remain completion-tracked
in the owning Phase 1 todo tasks, not only here:

| Excluded behavior | Owning completion task in [`todo.md`](./todo.md) |
|---|---|
| database transactions; installation persistence, upgrade, and rollback | §3 persistence/migrations and §6 `ModuleInstallationService.install` |
| comprehensive module command help and command-file behavior | §2 command-file registry and §8 module command/routing work |
| aligned conflict upgrade/rollback and `module diagnose` | §6 installation/diagnose implementation |

A later audit may move an item from this table to an audited invariant only after its
owning implementation task and focused test are complete.
