import { describe, expect, it } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { createFacadeFailure, createFacadeHelp, facadeFailureSchema, facadeHelpRequestSchema, facadeHelpResultSchema } from '../../../../src/core/agentTools/AgentToolFacade.js';

const digest = `sha256:${'a'.repeat(64)}` as const;
const selected = (operationId: string, relatedOperationIds: string[] = []) => ({
  operationId, moduleId: 'synthetic', moduleVersion: '1', profileId: 'profile', profileDeclarationVersion: 1, requiredCapabilityIds: ['cap.read'], descriptorDigest: digest,
  description: `Bounded ${operationId} operation.`, documentation: { apiVersion: 1 as const, summary: `Summary for ${operationId}.`, usages: [`Call ${operationId} with its request object.`], whenToUse: `Use ${operationId} for the selected synthetic task.`, relatedOperationIds },
  mutability: 'read-only' as const, requestSchemaVersion: '1', resultSchemaVersion: '1', requestSchemaTitle: 'Request', resultSchemaTitle: 'Result',
  requestSchema: { $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'Request', description: 'Bounded request.', type: 'object', additionalProperties: false, required: ['value'], properties: { value: { type: 'string', description: 'Bounded input value.', examples: ['safe-value'] } } },
  resultSchema: { $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'Result', description: 'Bounded result.', type: 'object', additionalProperties: false, properties: { ok: { type: 'boolean', description: 'Whether the operation completed.' } } }, maxInputBytes: 1024, maxOutputBytes: 2048,
});

describe('generic selected agent facade', () => {
  it('projects high-level and command-specific help only from selected tools', () => {
    const tools = [selected('synthetic.read@1', ['synthetic.other@1']), selected('synthetic.other@1')];
    const validator = new SchemaValidator();
    const overview = createFacadeHelp(tools);
    const detail = createFacadeHelp([tools[0]], 'synthetic.read@1');
    expect(validator.validate(facadeHelpResultSchema, overview).valid).toBe(true);
    expect(validator.validate(facadeHelpResultSchema, detail).valid).toBe(true);
    expect(overview.operations?.map((entry) => entry.operationId)).toEqual(['synthetic.other@1', 'synthetic.read@1']);
    expect(detail.command?.parameters).toEqual([expect.objectContaining({ name: 'value', description: 'Bounded input value.', required: true })]);
  });

  it('rejects unselected command help without disclosing the requested operation', () => {
    const validator = new SchemaValidator();
    expect(() => createFacadeHelp([selected('synthetic.read@1')], 'synthetic.other@1')).toThrow('The requested command is not selected');
    const failure = createFacadeFailure(undefined, 'synthetic.other@1', 'AGENT_FACADE_COMMAND_NOT_SELECTED', 'COMMAND_NOT_SELECTED', 'Not selected.', true, 'Call help().');
    expect(validator.validate(facadeFailureSchema, failure).valid).toBe(true);
    expect(failure.facadeFailure.documentation).toBeNull();
  });

  it('renders bounded schema diagnostics in the primary failure message', () => {
    const validator = new SchemaValidator();
    const failure = createFacadeFailure(selected('synthetic.read@1'), 'synthetic.read@1', 'INPUT_INVALID', 'INPUT_INVALID', 'Request validation failed.', true, 'Correct every listed issue.', [
      { path: '/kind', keyword: 'enum', message: 'must be equal to one of the allowed values (allowed values: unit, security)' },
      { path: '/title', keyword: 'minLength', message: 'must NOT have fewer than 3 characters (limit: 3)' },
    ]);
    expect(validator.validate(facadeFailureSchema, failure).valid).toBe(true);
    expect(failure.facadeFailure.message).toContain('allowed values: unit, security');
    expect(failure.facadeFailure.message).toContain('/title');
    expect(failure.facadeFailure.validationErrors).toHaveLength(2);
    expect(failure.facadeFailure.message.length).toBeLessThanOrEqual(2000);
  });

  it('bounds the diagnostic list and rendered failure message', () => {
    const errors = Array.from({ length: 40 }, (_, index) => ({ path: `/field${index}`, keyword: 'enum', message: `allowed values: option-${index}` }));
    const failure = createFacadeFailure(undefined, 'synthetic.read@1', 'INPUT_INVALID', 'INPUT_INVALID', 'Request validation failed.', true, 'Correct the request.', errors);
    expect(failure.facadeFailure.validationErrors).toHaveLength(32);
    expect(failure.facadeFailure.message.length).toBeLessThanOrEqual(2000);
    expect(failure.facadeFailure.message).not.toContain('/field32');
  });

  it('executes every declared negative schema example through Ajv', () => {
    const validator = new SchemaValidator();
    for (const schema of [facadeHelpRequestSchema, facadeFailureSchema, facadeHelpResultSchema]) for (const example of schema['x-negativeExamples'] as Array<{ data: unknown; reason: string }>) {
      expect(validator.validate(schema, example.data).valid, example.reason).toBe(false);
    }
  });
});