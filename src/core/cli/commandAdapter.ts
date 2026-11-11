/**
 * Command adapter.
 *
 * Bridges a VdbCommandModule (with parse/run + context) onto a yargs
 * CommandModule. Owns the lifecycle of the command context: it constructs a
 * context per invocation, runs the command, formats the result, and maps any
 * error to a uniform exit code.
 */

import type { Argv, CommandModule } from 'yargs';
import type { VdbCommandModule } from '../contracts/VdbCommandModule.js';
import type { VdbResolvedConfig } from '../config/configTypes.js';
import type { CommandRegistry } from './commandRegistry.js';
import { resolveConfig } from '../config/resolveConfig.js';
import { createContext } from './ContextFactory.js';
import type { VdbCommandContext } from '../contracts/VdbCommandContext.js';
import { JsonOutputFormatter } from '../contracts/OutputFormatter.js';
import { validateCommandInput } from './commandInputValidation.js';

/**
 * Global flags shared by every vdb command.
 */
export interface GlobalArgs {
  json?: boolean;
  'dry-run'?: boolean;
  namespace?: string | string[];
  verbose?: boolean;
  'command-file'?: string[];
}

/**
 * Hooks that let tests (and the runner) override how config and context are
 * produced. Defaults wire up the real config resolution and provider stack.
 */
export interface AdapterDeps {
  resolveConfig?: (cwd: string) => Promise<VdbResolvedConfig>;
  createContext?: typeof createContext;
  /** Override the working directory (defaults to process.cwd()). */
  cwd?: string;
  /** Sink for the formatted result (defaults to console.log). */
  writeOut?: (text: string) => void;
  /** Sink for formatted errors (defaults to console.error). */
  writeErr?: (text: string) => void;
  /** Called instead of process.exit on failure (defaults to process.exit). */
  onError?: (code: number) => void;
  /** Populated CLI command registry exposed to introspection modules. */
  registry?: CommandRegistry;
  /** Process-scoped context from startup; it is never closed by an individual command. */
  runtimeContext?: VdbCommandContext;
}

/**
 * Register the global options that apply to all commands on a yargs instance.
 */
export function applyGlobalOptions(yargs: Argv): Argv {
  return yargs
    .option('json', {
      type: 'boolean',
      description: 'Output machine-readable JSON',
      default: false,
      global: true,
    })
    .option('dry-run', {
      type: 'boolean',
      description: 'Preview changes without persisting them',
      default: false,
      global: true,
    })
    .option('namespace', {
      alias: 'n',
      type: 'string',
      description: 'Namespace to operate within',
      global: true,
    })
    .option('verbose', {
      alias: 'V',
      type: 'boolean',
      description: 'Show verbose output',
      default: false,
      global: true,
    })
    .option('command-file', {
      type: 'array',
      string: true,
      description: 'Execute one or more JSON command files sequentially',
      global: true,
    })
    .option('local', {
      type: 'boolean',
      description: 'Run an explicitly selected local maintenance or recovery command',
      global: true,
    })
    .option('db-host', { type: 'string', description: 'Explicit PostgreSQL host' })
    .option('db-port', { type: 'number', description: 'Explicit PostgreSQL port' })
    .option('db-name', { type: 'string', description: 'Explicit PostgreSQL database name' })
    .option('db-user', { type: 'string', description: 'Explicit PostgreSQL user' })
    .option('db-password', { type: 'string', description: 'Explicit PostgreSQL password' })
    .option('db-ssl', { type: 'boolean', description: 'Require PostgreSQL SSL' })
    .option('no-db-ssl', { type: 'boolean', description: 'Disable PostgreSQL SSL' });
}

/** A command-local repeatable `--namespace` must not become global context. */
function globalNamespace(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

/**
 * Convert a VdbCommandModule into a yargs CommandModule.
 */
export function toYargsCommand(
  module: VdbCommandModule,
  deps: AdapterDeps = {}
): CommandModule {
  const resolve = deps.resolveConfig ?? ((cwd: string) => resolveConfig(cwd));
  const buildContext = deps.createContext ?? createContext;
  const writeOut = deps.writeOut ?? ((t: string) => console.log(t));
  const writeErr = deps.writeErr ?? ((t: string) => console.error(t));
  const onError = deps.onError ?? ((code: number) => process.exit(code));

  return {
    command: module.command,
    describe: module.describe,
    builder: (yargs: Argv) => module.builder(yargs),
    handler: async (argv: unknown) => {
      const args = argv as GlobalArgs;
      const cwd = deps.cwd ?? process.cwd();
      const built = deps.runtimeContext ? undefined : buildContext({
        config: await resolve(cwd),
        jsonMode: Boolean(args.json),
        dryRun: Boolean(args['dry-run']),
        namespace: globalNamespace(args.namespace) || process.env.VDB_NAMESPACE?.trim() || 'default',
        registry: deps.registry,
      });
      const context = deps.runtimeContext ? {
        ...deps.runtimeContext,
        namespace: globalNamespace(args.namespace) || process.env.VDB_NAMESPACE?.trim() || deps.runtimeContext.namespace,
        jsonMode: Boolean(args.json),
        dryRun: Boolean(args['dry-run']),
      } : built!.context;
      const formatter = args.json && deps.runtimeContext ? new JsonOutputFormatter() : context.formatter;

      try {
        const input = await module.parse(argv, context);
        validateCommandInput(module, input);
        const result = await module.run(input, context);
        const output = formatter.format(result);
        if (output) {
          writeOut(output);
        }
        const exitCode = module.exitCode?.(input, result);
        if (exitCode && exitCode !== 0) onError(exitCode);
      } catch (error) {
        if (args.verbose) {
          console.error('Command error:', error);
        }
        
        const mapped = context.errors.map(error);
        const formatted = formatter.formatError(mapped);
        if (args.json) {
          writeOut(formatted);
        } else {
          writeErr(formatted);
        }
        onError(1);
      } finally {
        await built?.close();
      }
    },
  };
}
