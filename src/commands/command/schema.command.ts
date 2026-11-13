import type { Argv } from 'yargs';
import { VdbErrorCode } from '../../core/contracts/ErrorMapper.js';
import type { VdbCommandContext } from '../../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../core/contracts/VdbCommandModule.js';

export class CommandNotFoundError extends Error {
  readonly code = VdbErrorCode.COMMAND_NOT_FOUND;
  constructor(readonly commandName: string) {
    super(`Command not found: ${commandName}`);
    this.name = 'CommandNotFoundError';
    this.details = { commandName };
  }
  readonly details: { commandName: string };
}

export interface CommandSchemaInput { name: string; }
export interface CommandSchemaResult {
  name: string;
  command: string;
  describe: string;
  apiVersion: 1;
  examples: string[];
  supportsCommandFile: boolean;
  schemaPath?: string;
  hasInputSchema: boolean;
  authorityClass: 'user' | 'maintenance' | 'admin';
  /** Inline JSON Schema for normalized input, when the module declares one. */
  inputSchema?: Record<string, unknown>;
}

export const commandSchemaCommand: VdbCommandModule<CommandSchemaInput, CommandSchemaResult> = {
  apiVersion: 1,
  name: 'command schema',
  command: 'command schema <name>',
  describe: 'Show metadata and input-schema availability for a registered command',
  examples: ['vector command schema search', 'vector command schema "schema validate" --json'],
  supportsCommandFile: true,
  builder(yargs: Argv): Argv {
    return yargs.positional('name', { type: 'string', description: 'Registered command name', demandOption: 'Command name is required' });
  },
  parse(argv: unknown): CommandSchemaInput {
    return { name: ((argv as { name?: string }).name ?? '').trim() };
  },
  async run(input: CommandSchemaInput, context: VdbCommandContext): Promise<CommandSchemaResult> {
    const module = context.registry.get(input.name);
    if (!module) throw new CommandNotFoundError(input.name);
    return {
      name: module.name,
      command: module.command,
      describe: module.describe,
      apiVersion: module.apiVersion,
      examples: module.examples ?? [],
      supportsCommandFile: true,
      schemaPath: module.schemaPath,
      hasInputSchema: Boolean(module.inputSchema || module.schemaPath),
      authorityClass: module.authorityClass ?? 'user',
      inputSchema: module.inputSchema,
    };
  },
};