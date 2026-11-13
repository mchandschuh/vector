import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { SchemaValidator, type SchemaValidationIssue } from '../schemas/SchemaValidator.js';
import { VdbErrorCode } from '../contracts/ErrorMapper.js';
import type { CommandRegistry } from './commandRegistry.js';
import { resolveConfig } from '../config/resolveConfig.js';
import { createContext } from './ContextFactory.js';
import { validateCommandInput } from './commandInputValidation.js';
import type { VdbCommandContext } from '../contracts/VdbCommandContext.js';
import { assertCommandFileAuthority, type CommandAuthorityClass } from './commandAuthority.js';

export type CommandFileDocument = CommandFileEntry | readonly CommandFileEntry[];
export interface CommandFileEntry { command: string; args: Record<string, unknown>; }
export interface CommandFileRunResult { command: string; result: unknown; exitCode?: number; }
export interface CommandFileRunnerOptions {
  cwd?: string;
  dryRun?: boolean;
  namespace?: string;
  resolveConfig?: typeof resolveConfig;
  createContext?: typeof createContext;
  /** Process-scoped context assembled by startup; owned and closed by its caller. */
  runtimeContext?: VdbCommandContext;
  /** Server endpoint authority used to preflight every command before execution. */
  commandAuthorityClass?: CommandAuthorityClass;
}

export class CommandFileError extends Error {
  readonly code: typeof VdbErrorCode.COMMAND_ERROR | typeof VdbErrorCode.COMMAND_NOT_FOUND;
  readonly details: { path?: string; index?: number; errors?: SchemaValidationIssue[]; command?: string };
  constructor(message: string, details: CommandFileError['details'], code: CommandFileError['code'] = VdbErrorCode.COMMAND_ERROR) {
    super(message); this.name = 'CommandFileError'; this.code = code; this.details = details;
  }
}

const documentSchema: Record<string, unknown> = {
  oneOf: [
    { type: 'object', required: ['command'], properties: { command: { type: 'string', minLength: 1 }, args: { type: 'object' } }, additionalProperties: false },
    { type: 'array', minItems: 1, items: { type: 'object', required: ['command'], properties: { command: { type: 'string', minLength: 1 }, args: { type: 'object' } }, additionalProperties: false } },
  ],
};
const schemaValidator = new SchemaValidator();

/** Validate and normalize an in-memory command-file document. */
export function parseCommandFileDocument(parsed: unknown, source = 'command document'): CommandFileEntry[] {
  const validation = schemaValidator.validate(documentSchema, parsed);
  if (!validation.valid) throw new CommandFileError(`Command file '${source}' has an invalid document shape`, { path: source, errors: validation.errors });
  const entries = Array.isArray(parsed) ? parsed : [parsed];
  return entries.map((entry) => ({ command: (entry as { command: string }).command, args: (entry as { args?: Record<string, unknown> }).args ?? {} }));
}

export async function readCommandFile(path: string): Promise<CommandFileEntry[]> {
  const absolute = resolve(path);
  let parsed: unknown;
  try { parsed = JSON.parse(await readFile(absolute, 'utf8')); }
  catch (error) { throw new CommandFileError(`Could not read command file '${absolute}': ${error instanceof Error ? error.message : String(error)}`, { path: absolute }); }
  return parseCommandFileDocument(parsed, absolute);
}

/** Execute normalized command-file entries sequentially and stop on the first failure. */
export async function runCommandFileEntries(entries: readonly CommandFileEntry[], registry: CommandRegistry, options: CommandFileRunnerOptions = {}): Promise<CommandFileRunResult[]> {
  const cwd = options.cwd ?? process.cwd();
  const resolveRuntimeConfig = options.resolveConfig ?? resolveConfig;
  const makeContext = options.createContext ?? createContext;
  const config = options.runtimeContext ? undefined : await resolveRuntimeConfig(cwd);
  if (options.commandAuthorityClass) assertCommandFileAuthority(entries, registry, options.commandAuthorityClass);
  const results: CommandFileRunResult[] = [];
  for (const [index, entry] of entries.entries()) {
    const module = registry.get(entry.command);
    if (!module) throw new CommandFileError(`Command not found: ${entry.command}`, { index, command: entry.command }, VdbErrorCode.COMMAND_NOT_FOUND);
    const selectedNamespace = typeof entry.args.namespace === 'string' ? entry.args.namespace : options.namespace;
    const built = options.runtimeContext ? undefined : makeContext({ config: config!, jsonMode: true, dryRun: options.dryRun ?? false, namespace: selectedNamespace, registry });
    const context: VdbCommandContext = options.runtimeContext ? {
      ...options.runtimeContext,
      namespace: selectedNamespace?.trim() || process.env.VDB_NAMESPACE?.trim() || options.runtimeContext.namespace,
      jsonMode: true,
      dryRun: options.dryRun ?? false,
    } : built!.context;
    try {
      const input = await module.parse(entry.args, context);
      validateCommandInput(module, input);
      const result = await module.run(input, context);
      const exitCode = module.exitCode?.(input, result);
      results.push({ command: entry.command, result, ...(exitCode === undefined ? {} : { exitCode }) });
    } catch (error) {
      if (error instanceof CommandFileError) throw error;
      if (error && typeof error === 'object' && 'code' in error) throw error;
      throw new CommandFileError(error instanceof Error ? error.message : String(error), { index, command: entry.command });
    } finally { await built?.close(); }
  }
  return results;
}

/** Execute an in-memory command-file document with the same semantics as file execution. */
export async function runCommandFileDocument(document: unknown, registry: CommandRegistry, options: CommandFileRunnerOptions = {}): Promise<CommandFileRunResult[]> {
  return runCommandFileEntries(parseCommandFileDocument(document), registry, options);
}

/** Execute command-file entries sequentially and stop on the first failure. */
export async function runCommandFiles(paths: string[], registry: CommandRegistry, options: CommandFileRunnerOptions = {}): Promise<CommandFileRunResult[]> {
  const entries: CommandFileEntry[] = [];
  for (const path of paths) entries.push(...await readCommandFile(path));
  return runCommandFileEntries(entries, registry, options);
}
