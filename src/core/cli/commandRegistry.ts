import type { VdbCommandModule } from '../contracts/VdbCommandModule.js';

export class CommandRegistryConflictError extends Error {
  constructor(readonly commandName: string) { super(`Duplicate command registration for '${commandName}'.`); this.name = 'CommandRegistryConflictError'; }
}

/**
 * Command registry for looking up available commands.
 */
export interface CommandRegistry {
  /**
   * Get all registered commands.
   * @returns Array of all command modules
   */
  getAll(): VdbCommandModule[];

  /**
   * Get a command by name.
   * @param name Command name
   * @returns The command module or undefined if not found
   */
  get(name: string): VdbCommandModule | undefined;

  /**
   * Check if a command exists.
   * @param name Command name
   * @returns True if the command exists
   */
  has(name: string): boolean;

  /**
   * Register a command.
   * @param command Command module to register
   */
  register(command: VdbCommandModule): void;

  /**
   * Get command names.
   * @returns Array of command names
   */
  getNames(): string[];
}

/**
 * In-memory command registry implementation.
 */
export class InMemoryCommandRegistry implements CommandRegistry {
  private commands = new Map<string, VdbCommandModule>();

  getAll(): VdbCommandModule[] {
    return Array.from(this.commands.values());
  }

  get(name: string): VdbCommandModule | undefined {
    return this.commands.get(name);
  }

  has(name: string): boolean {
    return this.commands.has(name);
  }

  register(command: VdbCommandModule): void {
    const existing = this.commands.get(command.name);
    if (existing && existing !== command) throw new CommandRegistryConflictError(command.name);
    this.commands.set(command.name, command);
  }

  getNames(): string[] {
    return Array.from(this.commands.keys());
  }
}