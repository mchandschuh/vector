import Ajv2020 from 'ajv/dist/2020.js';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCHEMA_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'schemas', 'orchestrator-config.schema.json');

/**
 * `OrchestratorConfigValidator` -- validates a parsed orchestrator config
 * object against `automation/schemas/orchestrator-config.schema.json`
 * using Ajv, following the exact same `Ajv2020`/`allErrors: true`/
 * `strict: false` construction this repository already uses for schema
 * validation elsewhere (see `src/core/schemas/SchemaValidator.ts`).
 *
 * Fails closed with every validation error listed (not just the first),
 * plus a secondary, code-side check for the legacy migration form. New direct
 * pipeline configuration is fully closed and selected by the schema itself.
 *
 * IMPORTANT: whenever the config surface changes, update
 * `orchestrator-config.schema.json` in the same commit -- see
 * `automation/README.md`'s "Keeping the orchestrator config schema up to
 * date" section for the full procedure this class's fail-closed behavior
 * depends on staying honest.
 */
export class OrchestratorConfigValidator {
  /** @param {import('./agentic_task_registry.js').AgenticTaskRegistry} registry */
  constructor(registry) {
    this.registry = registry;
    const ajv = new Ajv2020({ allErrors: true, strict: false });
    const schema = JSON.parse(readFileSync(SCHEMA_PATH, 'utf8'));
    this.validateFn = ajv.compile(schema);
    this.schema = schema;
  }

  /**
   * @param {unknown} config
   * @returns {{ valid: boolean, errors: string[], taskName: string|null }}
   */
  validate(config) {
    const errors = [];
    const schemaValid = this.validateFn(config);
    if (!schemaValid) {
      for (const err of this.validateFn.errors ?? []) {
        errors.push(`${err.instancePath || '/'} ${err.message ?? 'is invalid'}`);
      }
    }

    let taskName = null;
    if (schemaValid && config && typeof config === 'object') {
      if (config.pipeline) return { valid: true, errors, taskName: 'pipeline' };
      const taskKeys = Object.keys(config).filter((k) => k !== 'monitoring');
      if (taskKeys.length === 0) {
        errors.push('No agentic-task key found (besides "monitoring"). Exactly one registered task must be configured.');
      } else if (taskKeys.length > 1) {
        errors.push(`Multiple agentic-task keys found (${taskKeys.join(', ')}); exactly one is supported per orchestrator invocation today.`);
      } else {
        taskName = taskKeys[0];
        if (!this.registry.has(taskName)) {
          errors.push(`Unknown agentic-task key "${taskName}". Registered tasks: ${this.registry.names().join(', ') || '(none)'}.`);
        }
      }
    }

    return { valid: errors.length === 0, errors, taskName };
  }
}
