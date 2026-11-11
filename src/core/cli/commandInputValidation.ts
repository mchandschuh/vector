import { SchemaValidator, type SchemaValidationIssue } from '../schemas/SchemaValidator.js';
import { VdbErrorCode } from '../contracts/ErrorMapper.js';
import type { VdbCommandModule } from '../contracts/VdbCommandModule.js';

export class CommandInputValidationError extends Error {
  readonly code = VdbErrorCode.COMMAND_SCHEMA_VALIDATION_FAILED;
  readonly details: { command: string; errors: SchemaValidationIssue[] };
  constructor(command: string, errors: SchemaValidationIssue[]) {
    super(`Command input failed schema validation for '${command}'`);
    this.name = 'CommandInputValidationError';
    this.details = { command, errors };
  }
}

const validator = new SchemaValidator();

/** Validate normalized command inputs only when the module declares a schema. */
export function validateCommandInput(module: VdbCommandModule, input: unknown): void {
  if (!module.inputSchema) return;
  const result = validator.validate(module.inputSchema, input);
  if (!result.valid) throw new CommandInputValidationError(module.name, result.errors);
}