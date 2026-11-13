import type { Argv } from 'yargs';
import type { VdbCommandContext } from './VdbCommandContext.js';
import type { CommandAuthorityClass } from '../cli/commandAuthority.js';

/**
 * A command module for the vdb CLI.
 * Defines the interface for all commands.
 */
export interface VdbCommandModule<TInput = unknown, TResult = unknown> {
  /**
   * API version for the command module.
   */
  readonly apiVersion: 1;

  /**
   * Name of the command.
   */
  readonly name: string;

  /**
   * The command string (as used in CLI).
   */
  readonly command: string;

  /**
   * Description of the command.
   */
  readonly describe: string;
  /** Minimum server endpoint authority required to execute this command. */
  readonly authorityClass?: CommandAuthorityClass;

  /**
   * Example usage strings for the command.
   */
  readonly examples?: string[];

  /**
   * Path to the JSON schema for command validation.
   */
  readonly schemaPath?: string;

  /** JSON Schema for normalized command input. Validated after parse(). */
  readonly inputSchema?: Record<string, unknown>;

  /** Loader-supplied provenance for built-in or external modules. */
  readonly moduleSource?: 'builtin' | 'custom';
  readonly modulePath?: string;

  /**
   * Whether the command supports command-file execution.
   */
  readonly supportsCommandFile: boolean;

  /**
   * Build the yargs command.
   * @param yargs The yargs instance
   * @returns The modified yargs instance
   */
  builder(yargs: Argv): Argv;

  /**
   * Parse command arguments.
   * @param argv Raw command arguments
   * @param context Command context
   * @returns Parsed input
   */
  parse(argv: unknown, context: VdbCommandContext): Promise<TInput> | TInput;

  /**
   * Run the command.
   * @param input Parsed command input
   * @param context Command context
   * @returns Command result
   */
  run(input: TInput, context: VdbCommandContext): Promise<TResult>;

  /** Optional result-aware non-zero exit for report commands that retain successful JSON output. */
  exitCode?(input: TInput, result: TResult): number | undefined;
}

/**
 * Base class for command modules.
 * Provides common functionality.
 */
export abstract class BaseCommandModule<TInput, TResult>
  implements VdbCommandModule<TInput, TResult>
{
  abstract readonly apiVersion: 1;
  abstract readonly name: string;
  abstract readonly command: string;
  abstract readonly describe: string;
  readonly supportsCommandFile: boolean = true;
  abstract schemaPath?: string;

  abstract builder(yargs: Argv): Argv;
  abstract parse(argv: unknown, context: VdbCommandContext): Promise<TInput> | TInput;
  abstract run(input: TInput, context: VdbCommandContext): Promise<TResult>;
}
