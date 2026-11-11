# Phase 1 Test Plan and Exit Evidence

## Module test ownership

Follow the repository-local [domain-module-development skill](../../../../.cline/skills/domain-module-development/SKILL.md): module domain tests live under `modules/<moduleId>/tests/`; core platform tests remain under `tests/`. Vitest discovers both, while `npm run test:modules` isolates the colocated module suites.

## Unit tests

| Area | Required proofs |
|---|---|
| Module contracts/registry | **Implemented contract tests:** public-barrel synthetic non-SDLC module fixture; source/status guards; stable full-identity fingerprints; active-install identity selection; deterministic sorted registry; exact-identity idempotence; version/source/entrypoint/integrity conflict rejection with original-entry preservation; module/source ID mismatch rejection; verifier/loader/installer interface composition without filesystem or storage effects. **Planned runtime tests:** trusted-root enforcement, API mismatch, integrity mismatch, and persisted cross-namespace loader behavior. |
| Domain-module portability | A synthetic non-SDLC module contributes its schema, predicate policy, validator, command, and audit provider through the public manifest, with no module-specific `src/core` change |
| Installation service | install, idempotent re-install, explicit aligned upgrade/rollback, transaction rollback; no partial active rollout |
| Definition resolver | exact predicate, namespace default, core default, provenance output |
| Contract validator | optional controls permissive; endpoint/category/cardinality/cycle failures block |
| Relationship classification | category remains `logical | evidentiary | lineage`; opaque module semantic family is preserved as policy provenance but cannot alter category/lineage authorization; legacy predicates receive no inferred family |
| Protected lineage | record update creates exactly one newer-version `revisionOf` immediate-predecessor edge; reverse read uses `hasRevision`; public/module/import writes reject lineage; legacy `previous-version` alias reads preserve raw ID/type and unresolved endpoints remain explicit |
| Dry-run planner | no write transaction or durable/external side effect; stable sorted plan; same valid/invalid/warning policy outcome as execution under unchanged state; facade and generic commands share plan semantics |
| Audit matrix coverage | Every stable matrix rule has focused unit/integration/audit evidence; every blocking rule proves rollback/non-persistence; every audit rule proves report and strict-mode behavior |
| Transaction facade | validator reads candidate edge and cannot observe uncommitted data outside transaction |
| SDLC rules | recursive work decomposition allowed; decomposition cycle rejected; declared endpoint pairs enforced |
| Definition artifact audit | Draft 2020-12 compilation through production `SchemaValidator`; trusted core common-types `$ref` resolution; valid catalog; invalid embedded/common-type schema; duplicate logical ID; module-root ownership mismatch |
| Schema documentation | Every core/common/embedded schema property has a detailed semantic description; undocumented fields fail the pre-load audit |
| Module catalog | Every definition appears exactly once; metadata agrees with its artifact; future-reserved entries compile but are omitted from catalog-derived installation selection; generated combined catalog is current |
| SDLC domain scenarios | Pre-runtime reference evaluator proves `sdlc_*` accepted/rejected topology, document contracts, endpoint policies, recursive decomposition/cycle rejection, all cross-namespace options, generic fallback, and future-reserved exclusion |

## Integration tests

- PostgreSQL migrations preserve legacy relationships and mark unresolved endpoint
  versions rather than inventing them.
- Core default definition permits arbitrary generic relationships.
- Module installation atomically creates schemas, definitions, projections, and
  installation metadata.
- Persisted installation source is read at startup and the module is loaded before a
  generic operation touches governed records.
- Candidate edge/projection is absent after every validation rejection.
- The same namespace/module installation can be re-run without unnecessary schema
  versions.
- Two active namespaces with the same module runtime identity load one shared
  implementation; any identity disagreement produces stable `MODULE_CONFLICT`
  diagnostics regardless of row/load order and registers no implementation.
- Aligned module upgrade/rollback changes all affected active installations,
  definitions, and projections atomically; injected failure leaves the prior identity
  active in every namespace.
- A fresh process with an incompatible active module still runs core-only `doctor`,
  `module list`, `module diagnose`, and `init --dry-run`; outputs expose the stable
  activation error, imports no module/custom command, and every governed command and
  command-file invocation remains fail-closed with the original envelope.
- Dry-run fixtures prove module install, schema/definition activation, generic
  add/update/relate, and a module facade return deterministic plans while records,
  relationships, schemas, definitions, projections, installation rows, ID sequences,
  and external-effect fakes remain unchanged.
- Migration/query fixtures preserve legacy categories and return unresolved semantic
  classification rather than infer a family from historical predicate text.
- Lineage migration fixtures preserve relationship IDs, normalize only proven
  system-managed `previous-version` rows at read time, reject cross-logical/version
  mismatches, and never reinterpret user-authored relationship text as `revisionOf`.

## Command and CLI-routing tests

- Each `module` subcommand dispatches to its distinct handler and documents required
  options in `--help`.
- Each Phase 1 `sdlc` command dispatches/validates its normalized input correctly.
- Generic `relate` and `sdlc relate` reject the same governed invalid mutation.
- JSON output parses as the existing success/failure envelope.
- Command-file execution covers a successful install/relate sequence and a rejected
  mutation that leaves state unchanged.
- Command-file execution uses the exact composed startup registry/context (not a
  replacement context), accepts every registered command through the universal
  `supportsCommandFile: true` contract, and proves fresh-process parity with interactive
  persisted-module success plus
  integrity/conflict failure envelopes before import or routing.

## Strict operator audit

`npm run audit:module-contracts` runs
[`module-contract-audit.md`](./module-contract-audit.md)'s contract-only invariants:
public-barrel portability, synthetic non-SDLC contribution slots, auxiliary artifact
provenance, complete/deterministic identity, active-only installation selection,
deterministic idempotent/fail-closed registry semantics, and verifier/loader/service
interface composition. Its explicit non-goals are completion-tracked by the dedicated
Phase 1 todo item and the owning source/loading, persistence, routing, and error tasks.

`npm run audit:definitions` runs `scripts/test/definition_artifacts_test.js --strict`.
It is a pre-load check over every `modules/*/schemas/definitions/**/*.definition.json`
file and uses the production `DefinitionArtifactAuditor`/`SchemaValidator` path. It
must prove module-root ownership, parseable envelopes, unique stable logical IDs,
valid materialized schema/policy records, and compilation of every core meta-schema
and embedded record schema before a module installer opens a database transaction.

Create `scripts/test/sdlc_domain_contract_test.js` and an npm script. Its `--strict` mode
must print context, commands, raw stdout/stderr, exit codes, parsed JSON assertions,
and explicit invariant checks for:

1. module help and command help;
2. trusted module install and idempotent re-install;
3. persisted-installation discovery;
4. generic unrestricted relationship success;
5. valid SDLC request-to-test chain;
6. invalid endpoint rejection;
7. recursive decomposition success and cycle rejection;
8. rejected-write non-persistence;
9. audit output and strict failure behavior.

## Phase 1 completion checklist

- [ ] New services and validators have success/error/state-preservation unit tests.
- [ ] All migrations and indexes have integration coverage.
- [ ] All module/SDLC nested help surfaces and routing are covered.
- [ ] `scripts/test/sdlc_module_test.js --strict` passes.
- [ ] `npm run audit:definitions` passes before any module definition is loaded.
- [ ] Existing full unit/integration suite remains green.
