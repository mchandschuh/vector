# Phase 7: Command Introspection

## Delivered

The read-only `command` family exposes the modules loaded into the active CLI registry:

- `vector command list [--prefix <prefix>]` lists command name, invocation, and description.
- `vector command schema <name>` returns module metadata, examples, command-file support, and the truthful availability of a registered input-schema path.
- `vector command module list` lists safe capability metadata for every registered module.

The CLI now passes its populated `InMemoryCommandRegistry` through the command adapter into every command context. This makes introspection accurate for the current CLI process and avoids exposing parse/run implementations or fabricating schemas from yargs configuration. Unknown names map to `COMMAND_NOT_FOUND`.

## Verification

- Unit behavior: `tests/unit/commands/command.introspection.test.ts`
- Multiword family routing: `tests/unit/cli/main.test.ts`
- Operator audit: `npm run test:command-introspection`