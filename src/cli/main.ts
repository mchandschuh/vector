#!/usr/bin/env node

import yargs from 'yargs';
import type { Argv } from 'yargs';
import { hideBin } from 'yargs/helpers';
import { readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import { InMemoryCommandRegistry } from '../core/cli/commandRegistry.js';
import { applyGlobalOptions, toYargsCommand } from '../core/cli/commandAdapter.js';
import type { AdapterDeps } from '../core/cli/commandAdapter.js';
import type { CommandRegistry } from '../core/cli/commandRegistry.js';
import { loadCustomCommandModules } from '../core/cli/customCommandLoader.js';
import { readCommandFile, runCommandFiles } from '../core/cli/commandFileRunner.js';
import { JsonOutputFormatter, HumanOutputFormatter } from '../core/contracts/OutputFormatter.js';
import { DefaultErrorMapper } from '../core/contracts/ErrorMapper.js';
import { prepareBuiltinCommand } from '../core/cli/builtinCommandSchemas.js';
import { startCliRuntime, startEmergencyCliRuntime, startStorageMigrationRuntime } from '../core/cli/runtimeStartup.js';
import { storageMigrateCommand } from '../commands/storage-migrate.command.js';
import { parseCliDatabaseArgs } from '../core/config/resolveConfig.js';
import { VectorServerClient, VectorServerTransportError } from '../server/clientTransport.js';
import { authorityForCliArgs, authorityForCommandFile } from '../core/cli/commandAuthority.js';

export interface CreateCliOptions {
  adapterDeps?: Parameters<typeof toYargsCommand>[1];
  args?: readonly string[];
  /** Disable yargs process termination when the CLI is embedded in the server. */
  embedded?: boolean;
}

/**
 * vdb - A versioned semantic vector database CLI for coding agents
 */

/**
 * Auto-discover all command modules from the commands directory.
 */
export async function discoverCommands(): Promise<VdbCommandModule[]> {
  const modules: VdbCommandModule[] = [];
  
  // Get the directory of this file
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const commandsDir = join(__dirname, '../commands');
  
  const commandPaths = findCommandPaths(commandsDir);

  // Import command files at any depth so nested command families work.
  for (const commandPath of commandPaths) {
    const mod = await import(commandPath);
    // Find the command - look for any property with name and command
    const command = Object.values(mod).find((v): v is VdbCommandModule =>
      typeof v === 'object' && v !== null && 'name' in v && 'command' in v
    ) as VdbCommandModule | undefined;

    if (command && command.name && command.command) {
      modules.push(prepareBuiltinCommand(command as VdbCommandModule));
    }
  }
  
  return [...modules, ...await loadCustomCommandModules(undefined, modules.map((module) => module.name))];
}

/** Built-ins are safe to discover for the recovery runtime; custom code is not. */
export async function discoverBuiltinCommands(): Promise<VdbCommandModule[]> {
  const previous = process.env.VDB_COMMAND_PATHS;
  try { delete process.env.VDB_COMMAND_PATHS; return await discoverCommands(); }
  finally { if (previous === undefined) delete process.env.VDB_COMMAND_PATHS; else process.env.VDB_COMMAND_PATHS = previous; }
}

function findCommandPaths(directory: string): string[] {
  const compiledRuntime = fileURLToPath(import.meta.url).endsWith('/dist/cli/main.js');
  const commandSuffix = compiledRuntime ? '.command.js' : '.command.ts';
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return findCommandPaths(path);
    return entry.isFile() && entry.name.endsWith(commandSuffix) ? [path] : [];
  });
}

export function createCli(commands: VdbCommandModule[], options: CreateCliOptions = {}) {
  const registry = options.adapterDeps?.registry ?? new InMemoryCommandRegistry();
  if (!options.adapterDeps?.registry) for (const command of commands) registry.register(command);

  let cli = applyGlobalOptions(
    yargs(options.args ? [...options.args] : hideBin(process.argv))
      .scriptName('vector')
      .version('0.1.0')
      .alias('v', 'version')
      .alias('h', 'help')
  );
  if (options.embedded) cli = cli.exitProcess(false);

  const commandFamilies = [...new Set(
    registry.getAll()
      .filter((command) => command.name.trim().includes(' '))
      .map((command) => command.name.trim().split(/\s+/, 1)[0]!)
  )].sort();
  const familyCommands = new Map(
    commandFamilies.map((family) => [
      family,
      registry.getAll().filter((command) => command.name.startsWith(`${family} `)),
    ])
  );
  const otherCommands = registry
    .getAll()
    .filter((command) => !commandFamilies.some((family) => command.name.startsWith(`${family} `)));

  for (const command of otherCommands) {
    cli = cli.command(toYargsCommand(command, { ...options.adapterDeps, registry }));
  }

  for (const family of commandFamilies) {
    const commandsInFamily = familyCommands.get(family) ?? [];
    if (commandsInFamily.length === 0) continue;

    cli = cli.command({
      command: `${family} <subcommand>`,
      describe: family === 'schema'
        ? 'Manage versioned JSON schemas'
        : family === 'namespace'
          ? 'Manage namespaces'
          : family === 'command' ? 'Inspect registered command modules'
            : `Run ${family} command modules`,
      builder: (yargs) => {
        registerNestedCommands(yargs, commandsInFamily, `${family} `, options.adapterDeps, registry);
        return yargs.demandCommand(1, `You must provide a ${family} subcommand`);
      },
      handler: () => undefined,
    });
  }

  // Add examples from each command
  for (const command of commands) {
    if (command.examples?.length) {
      for (const example of command.examples) {
        cli = cli.example(example, '');
      }
    }
  }

  return cli
    .demandCommand(1, 'You must provide a command')
    .help()
    .alias('help', 'h')
    .epilogue('For more information, see the README');
}

/**
 * Yargs only dispatches the first token of sibling command strings. Group shared
 * literal prefixes recursively so `sdlc evidence attest` and `sdlc evidence verify`
 * keep separate handlers instead of the last registration winning.
 */
function registerNestedCommands(yargs: Argv, commands: VdbCommandModule[], prefix: string, deps: AdapterDeps | undefined, registry: CommandRegistry): void {
  const groups = new Map<string, VdbCommandModule[]>();
  for (const command of commands) {
    const token = command.command.slice(prefix.length).trim().split(/\s+/, 1)[0];
    if (!token) continue;
    groups.set(token, [...(groups.get(token) ?? []), command]);
  }
  for (const [token, grouped] of groups) {
    if (grouped.length === 1) {
      const command = grouped[0]!;
      yargs.command(toYargsCommand({ ...command, command: command.command.slice(prefix.length) }, { ...deps, registry }));
      continue;
    }
    yargs.command({
      command: `${token} <subcommand>`,
      describe: `Run ${prefix.trim()} ${token} commands`,
      builder: (nested: Argv) => {
        registerNestedCommands(nested, grouped, `${prefix}${token} `, deps, registry);
        return nested.demandCommand(1, `You must provide a ${token} subcommand`);
      },
      handler: () => undefined,
    });
  }
}

// Main entry point
function commandFileArguments(args: string[]): { paths: string[]; json: boolean; dryRun: boolean; namespace?: string } {
  const paths: string[] = [];
  let json = false;
  let dryRun = false;
  let namespace: string | undefined;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--json') json = true;
    if (arg === '--dry-run') dryRun = true;
    if (arg === '--namespace' || arg === '-n') namespace = args[++index];
    if (arg === '--command-file') paths.push(args[++index] ?? '');
    if (arg.startsWith('--command-file=')) paths.push(arg.slice('--command-file='.length));
  }
  return { paths: paths.filter(Boolean), json, dryRun, namespace };
}

const emergencyCommandNames = new Set(['init', 'doctor', 'module list', 'module show', 'module validate', 'module diagnose']);
const valueBearingOptions = new Set(['--namespace', '-n', '--command-file', '--db-host', '--db-port', '--db-name', '--db-user', '--db-password', '--expected-version']);
const nonValueOptions = new Set(['--local', '--json', '--verbose', '-V', '--dry-run', '--reset', '-r', '--assert-healthy', '--db-ssl', '--no-db-ssl']);

function commandPositionals(args: readonly string[]): string[] | undefined {
  const positionals: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    if (valueBearingOptions.has(arg)) {
      index += 1;
      continue;
    }
    if (arg.startsWith('--namespace=') || arg.startsWith('--command-file=') || arg.startsWith('--db-host=') || arg.startsWith('--db-port=') || arg.startsWith('--db-name=') || arg.startsWith('--db-user=') || arg.startsWith('--db-password=') || arg.startsWith('--expected-version=')) continue;
    if (arg.startsWith('-')) {
      if (!nonValueOptions.has(arg)) return undefined;
      continue;
    }
    positionals.push(arg);
  }
  return positionals;
}

export function emergencyCommandName(args: readonly string[]): string | undefined {
  if (args.some((arg) => arg === '--command-file' || arg.startsWith('--command-file='))) return undefined;
  const positionals = commandPositionals(args);
  if (!positionals) return undefined;
  const name = positionals[0] === 'module' && (positionals[1] === 'show' || positionals[1] === 'validate')
    ? positionals.slice(0, 2).join(' ')
    : positionals.join(' ');
  return emergencyCommandNames.has(name) ? name : undefined;
}

/** Extract only the exact nested install command; unknown invocations retain normal startup checks. */
export function moduleInstallCandidateId(args: readonly string[]): string | undefined {
  const positionals = commandPositionals(args);
  if (!positionals) return undefined;
  return positionals[0] === 'module' && positionals[1] === 'install' && typeof positionals[2] === 'string' ? positionals[2] : undefined;
}

/** Exact DevOps command selection before normal runtime startup/module loading. */
export function isStorageMigrateCommand(args: readonly string[]): boolean {
  if (args.some((arg) => arg === '--command-file' || arg.startsWith('--command-file='))) return false;
  const positionals = commandPositionals(args);
  if (!positionals) return false;
  return positionals.length === 2 && positionals[0] === 'storage' && positionals[1] === 'migrate';
}

async function runStorageMigrationCommand(args: readonly string[]): Promise<boolean> {
  if (!isStorageMigrateCommand(args) || !args.includes('--local')) return false;
  const runtime = await startStorageMigrationRuntime({ command: storageMigrateCommand, cliArgs: parseCliDatabaseArgs(args) });
  try {
    const cli = createCli([...runtime.commands], { adapterDeps: { runtimeContext: runtime.context, registry: runtime.registry } });
    await cli.parseAsync();
  } finally {
    await runtime.close();
  }
  return true;
}

async function runEmergencyCommand(startupError: unknown, args: readonly string[]): Promise<boolean> {
  // Recovery remains available only when the operator explicitly requested the local path;
  // an unavailable managed server must not silently start a competing runtime.
  if (!args.includes('--local')) return false;
  const name = emergencyCommandName(args);
  if (!name) return false;
  const mapped = new DefaultErrorMapper().map(startupError);
  const builtins = await discoverBuiltinCommands();
  const commands = builtins.filter((command) => emergencyCommandNames.has(command.name));
  const runtime = await startEmergencyCliRuntime({ commands, moduleStartupFailure: mapped, cliArgs: parseCliDatabaseArgs(args) });
  try {
    const cli = createCli([...runtime.commands], { adapterDeps: { runtimeContext: runtime.context, registry: runtime.registry } });
    await cli.parseAsync();
  } finally { await runtime.close(); }
  return true;
}

export async function main() {
  const args = hideBin(process.argv);
  try {
    if (await runStorageMigrationCommand(args)) return;
    if (!isExplicitLocalCommand(args)) {
      const server = new VectorServerClient();
      const metadataRegistry = new InMemoryCommandRegistry();
      for (const command of await discoverBuiltinCommands()) metadataRegistry.register(command);
      const commandFile = commandFileArguments(args);
      if (commandFile.paths.length > 0) {
        const entries = [];
        for (const path of commandFile.paths) entries.push(...await readCommandFile(path));
        const authority = authorityForCommandFile(entries, metadataRegistry);
        const response = authority === 'admin'
          ? await server.adminCommandFile(entries, {}, { dryRun: commandFile.dryRun, namespace: commandFile.namespace })
          : authority === 'maintenance'
            ? await server.maintenanceCommandFile(entries, {}, { dryRun: commandFile.dryRun, namespace: commandFile.namespace })
            : await server.commandFile(entries, {}, { dryRun: commandFile.dryRun, namespace: commandFile.namespace });
        const formatter = commandFile.json ? new JsonOutputFormatter() : new HumanOutputFormatter();
        process.stdout.write(`${formatter.format(response)}\n`);
        process.exitCode = response.exitCode ?? 0;
        return;
      }
      const authority = authorityForCliArgs(args, metadataRegistry);
      const response = authority === 'admin'
        ? await server.adminCli(args)
        : authority === 'maintenance'
          ? await server.maintenanceCli(args)
          : await server.cli(args);
      if (response.stdout) process.stdout.write(response.stdout.endsWith('\n') ? response.stdout : `${response.stdout}\n`);
      if (response.stderr) process.stderr.write(response.stderr.endsWith('\n') ? response.stderr : `${response.stderr}\n`);
      process.exitCode = response.exitCode;
      return;
    }
    const runtime = await startCliRuntime({ discoverCommands, installationModuleId: moduleInstallCandidateId(args), cliArgs: parseCliDatabaseArgs(args) });
    const commandFile = commandFileArguments(args);
    try {
      if (commandFile.paths.length > 0) {
    const formatter = commandFile.json ? new JsonOutputFormatter() : new HumanOutputFormatter();
    try {
      const results = await runCommandFiles(commandFile.paths, runtime.registry, { dryRun: commandFile.dryRun, namespace: commandFile.namespace, runtimeContext: runtime.context });
      console.log(formatter.format({ action: 'command-file', results, total: results.length, dryRun: commandFile.dryRun }));
      const exitCode = results.find((result) => result.exitCode !== undefined)?.exitCode;
      if (exitCode) process.exitCode = exitCode;
    } catch (error) {
      console[commandFile.json ? 'log' : 'error'](formatter.formatError(new DefaultErrorMapper().map(error)));
      process.exitCode = 1;
    }
    return;
      }
      const cli = createCli([...runtime.commands], { adapterDeps: { runtimeContext: runtime.context, registry: runtime.registry } });
      await cli.parseAsync();
    } finally { await runtime.close(); }
  } catch (error) {
    let failure = error;
    try {
      if (await runEmergencyCommand(failure, args)) return;
    } catch (emergencyError) { failure = emergencyError; }
    const json = args.includes('--json');
    const formatter = json ? new JsonOutputFormatter() : new HumanOutputFormatter();
    if (failure instanceof VectorServerTransportError) {
      console[json ? 'log' : 'error'](JSON.stringify(transportErrorEnvelope(failure)));
    } else {
      console[json ? 'log' : 'error'](formatter.formatError(new DefaultErrorMapper().map(failure)));
    }
    process.exitCode = 1;
  }
}

/**
 * A command rejected by the server keeps the server's structured envelope (for example
 * COMMAND_SCHEMA_VALIDATION_FAILED with its details); only failures of the transport itself are
 * reported with a VECTOR_SERVER_* code.
 */
export function transportErrorEnvelope(failure: VectorServerTransportError): { error: string; message: string; details?: unknown } {
  const server = failure.serverError;
  if (!server) return { error: failure.code, message: failure.message };
  return { error: server.error, message: server.message ?? failure.message, ...(server.details === undefined ? {} : { details: server.details }) };
}

export function isExplicitLocalCommand(args: readonly string[]): boolean {
  return args.includes('--local') && (
    isStorageMigrateCommand(args)
    || emergencyCommandName(args) !== undefined
    || moduleInstallCandidateId(args) !== undefined
    || args.some((arg) => arg === 'init')
    || args.filter((arg) => !arg.startsWith('-')).slice(0, 2).join(' ') === 'namespace create'
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  void main();
}