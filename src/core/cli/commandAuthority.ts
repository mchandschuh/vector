import type { CommandRegistry } from './commandRegistry.js';
import type { VdbCommandModule } from '../contracts/VdbCommandModule.js';

export const COMMAND_AUTHORITY_CLASSES = ['user', 'maintenance', 'admin'] as const;
export type CommandAuthorityClass = (typeof COMMAND_AUTHORITY_CLASSES)[number];

const AUTHORITY_RANK: Record<CommandAuthorityClass, number> = {
  user: 0,
  maintenance: 1,
  admin: 2,
};

export class CommandAuthorityError extends Error {
  readonly code = 'COMMAND_AUTHORITY_DENIED' as const;

  constructor(
    readonly command: string,
    readonly commandAuthority: CommandAuthorityClass,
    readonly endpointAuthority: CommandAuthorityClass,
  ) {
    super(`Command '${command}' requires ${commandAuthority} authority; endpoint permits ${endpointAuthority}.`);
    this.name = 'CommandAuthorityError';
  }
}

export function commandAuthorityClass(command: Pick<VdbCommandModule, 'authorityClass'>): CommandAuthorityClass {
  return command.authorityClass ?? 'user';
}

export function authorityForCliArgs(args: readonly string[], registry?: CommandRegistry): CommandAuthorityClass {
  const command = registry ? commandForCliArgs(args, registry) : undefined;
  return command ? commandAuthorityClass(command) : 'user';
}

export function assertCommandAuthority(command: VdbCommandModule, endpointAuthority: CommandAuthorityClass): void {
  const required = commandAuthorityClass(command);
  if (AUTHORITY_RANK[required] > AUTHORITY_RANK[endpointAuthority]) {
    throw new CommandAuthorityError(command.name, required, endpointAuthority);
  }
}

export function commandForCliArgs(args: readonly string[], registry: CommandRegistry): VdbCommandModule | undefined {
  const tokens: string[] = [];
  const valueOptions = new Set(['--namespace', '-n', '--command-file', '--db-host', '--db-port', '--db-name', '--db-user', '--db-password']);
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    if (valueOptions.has(arg)) {
      index += 1;
      continue;
    }
    if (arg.startsWith('--namespace=') || arg.startsWith('--command-file=') || arg.startsWith('--db-host=') || arg.startsWith('--db-port=') || arg.startsWith('--db-name=') || arg.startsWith('--db-user=') || arg.startsWith('--db-password=')) continue;
    if (arg.startsWith('-')) continue;
    tokens.push(arg);
  }
  return registry.getAll()
    .filter((command) => {
      const commandTokens = command.name.split(/\s+/).filter(Boolean);
      return tokens.slice(0, commandTokens.length).join(' ') === command.name;
    })
    .sort((left, right) => right.name.length - left.name.length)[0];
}

export function assertCliCommandAuthority(args: readonly string[], registry: CommandRegistry, endpointAuthority: CommandAuthorityClass): void {
  if (args.includes('--local')) throw new CommandAuthorityError('cli --local', 'maintenance', endpointAuthority);
  const command = commandForCliArgs(args, registry);
  if (command) assertCommandAuthority(command, endpointAuthority);
}

export function assertCommandFileAuthority(entries: readonly { readonly command: string }[], registry: CommandRegistry, endpointAuthority: CommandAuthorityClass): void {
  for (const [index, entry] of entries.entries()) {
    const command = registry.get(entry.command);
    if (!command) continue;
    try {
      assertCommandAuthority(command, endpointAuthority);
    } catch (error) {
      if (error instanceof CommandAuthorityError) throw new CommandAuthorityError(`${entry.command} (entry ${index})`, error.commandAuthority, error.endpointAuthority);
      throw error;
    }
  }
}

/** Select the least-privileged endpoint that can execute every command-file entry. */
export function authorityForCommandFile(entries: readonly { readonly command: string }[], registry: CommandRegistry): CommandAuthorityClass {
  return entries.reduce<CommandAuthorityClass>((authority, entry) => {
    const command = registry.get(entry.command);
    if (!command) return authority;
    const required = commandAuthorityClass(command);
    return AUTHORITY_RANK[required] > AUTHORITY_RANK[authority] ? required : authority;
  }, 'user');
}