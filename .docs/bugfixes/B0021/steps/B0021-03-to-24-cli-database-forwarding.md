# B0021-03 through B0021-24 — Review failing audit CLI database forwarding

## Investigation finding

The failed-audit inventory contains a repeated configuration defect: runtime audit
scripts launch `src/cli/main.ts` child processes without the explicit `--db-*` values
owned by the aggregate runner. Those children fall back to unrelated resolver/default
configuration and fail before exercising the audit behavior.

The affected runtime scripts are:

`concurrent_writer_test.js`, `default_schemas_test.js`, `doctor_test.js`,
`lineage_test.js`, `namespace_test.js`, `relationship-governance_test.js`,
`relationships_explain_test.js`, `schema_lifecycle_test.js`,
`semantic_search_test.js`, `temporal_command_routing_test.js`,
`temporal_policy_definition_test.js`, `temporal_interval_test.js`,
`temporal_definition_compatibility_test.js`, `temporal_query_determinism_test.js`,
`temporal_watermark_ordering_test.js`, `temporal_portability_test.js`,
`temporal_transfer_test.js`, and `temporal_lifecycle_test.js`.

The static/provider-free failures and module-fixture tests that intentionally validate
configuration-file behavior are not changed by this forwarding batch.

## Investigation evidence

- Aggregate baseline: 48 failed, including CLI/runtime failures with `INTERNAL_ERROR`.
- Source inventory: the affected scripts contain `spawnSync`/`spawn` calls using `[CLI,
  ...args]` or literal CLI command arrays without `auditDatabaseArgs`.
- B0021-01 and B0021-02 focused repairs proved that forwarding the explicit arguments
  restores nested CLI operation against the prepared fixture.

## Repair

Each affected script now parses the canonical audit database arguments and appends them
to runtime CLI child processes, including asynchronous writer children and cleanup
children. Provider-free probes remain unchanged.

Validation is the focused audit set against a fresh prepared fixture, JavaScript syntax,
TypeScript checks where applicable, and teardown/absence.

## Current evidence

- Updated 16 scripts in this batch.
- No remaining failed audit with a CLI child launcher lacks the shared parser.
- Syntax and `npm run typecheck` passed.
- Fresh fixture preparation, `doctor`, `namespace`, `default_schemas`, and
  `concurrent_writer` passed; teardown/data absence passed.
- Fresh aggregate validation completed on 2026-09-27: 155 selected, 154 passed, 0 failed,
  and 1 excluded live-evidence block; teardown/absence passed.