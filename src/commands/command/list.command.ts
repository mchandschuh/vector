import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../core/contracts/VdbCommandModule.js';

export interface CommandListInput { prefix?: string; }
export interface CommandListItem { name: string; command: string; describe: string; authorityClass: 'user' | 'maintenance' | 'admin'; }
export interface CommandListResult { commands: CommandListItem[]; total: number; }

export const commandListCommand: VdbCommandModule<CommandListInput, CommandListResult> = {
  apiVersion: 1,
  name: 'command list',
  command: 'command list',
  describe: 'List registered command modules',
  examples: ['vector command list', 'vector command list --prefix schema --json'],
  inputSchema: { type: 'object', properties: { prefix: { type: 'string' } }, additionalProperties: false },
  supportsCommandFile: true,
  builder(yargs: Argv): Argv {
    return yargs.option('prefix', { type: 'string', description: 'Only include command names beginning with this prefix' });
  },
  parse(argv: unknown): CommandListInput {
    return { prefix: (argv as { prefix?: string }).prefix?.trim() || undefined };
  },
  async run(input: CommandListInput, context: VdbCommandContext): Promise<CommandListResult> {
    const prefix = input.prefix?.toLocaleLowerCase();
    const commands = context.registry.getAll()
      .filter((module) => !prefix || module.name.toLocaleLowerCase().startsWith(prefix))
      .map((module) => ({ name: module.name, command: module.command, describe: module.describe, authorityClass: module.authorityClass ?? 'user' }))
      .sort((left, right) => left.name.localeCompare(right.name));
    return { commands, total: commands.length };
  },
};