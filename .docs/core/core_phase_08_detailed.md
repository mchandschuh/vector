# Phase 8: Advanced Features

## Delivered

### Command-file execution

`vector --command-file <path> [--command-file <path> ...] [--dry-run] [--json]` accepts either a single object or an ordered array of objects:

```json
{ "command": "custom echo", "args": { "text": "hello" } }
```

Files are read in CLI order, entries run sequentially, and execution stops at the first failure. The runner validates the document shape, resolves a module from the current registry, parses its normalized input, validates that input against the module's JSON Schema, and only then runs it. Results are aggregated under `action: "command-file"`.

### JSON Schema validation

`VdbCommandModule` now supports `inputSchema`, an inline JSON Schema for normalized input. Command-file support is **runner-level and universal**: every built-in module receives a canonical schema at registry registration, while custom modules must declare their schema. The shared CLI adapter and command-file runner enforce schemas after `parse()` and before `run()`. Rejection maps to `COMMAND_SCHEMA_VALIDATION_FAILED` with normalized Ajv issues. `vector command schema <name>` returns the schema.

### External command modules

`VDB_COMMAND_PATHS` accepts platform-delimited paths to `.command.js`, `.command.mjs`, or `.command.ts` files and directories. Modules must:

- export a valid `apiVersion: 1` command module,
- not conflict with an existing command name, and
- declare `inputSchema` (all loaded commands may be invoked from a command file).

`vector command module list --json` reports built-in/custom provenance and the custom module path. Loader failures are mapped as `COMMAND_ERROR` and prevent partial startup.

## Verification

- Unit coverage: `tests/unit/cli/commandFileRunner.test.ts`, `tests/unit/cli/customCommandLoader.test.ts`, and `tests/unit/cli/commandAdapter.test.ts`.
- Operator audit: `npm run test:advanced-features` creates a disposable external module and command files, then proves discovery, direct routing, ordered command-file execution, and schema-rejection non-execution.