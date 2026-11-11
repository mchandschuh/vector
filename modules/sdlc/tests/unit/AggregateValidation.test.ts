import { describe, expect, it, vi } from 'vitest';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { aggregateValidationInputSchema, aggregateValidationResultSchema, mapAggregateSchemaErrors, validateAggregateInput, verifyExactReference } from '../../src/AggregateValidation.mjs';
import { createAggregateCommands } from '../../src/AggregateCommands.mjs';

const productRef = { namespace: 'team', logicalId: 'product.portal', recordId: 'product-v1', version: 1 };
const featureInput = () => ({ aggregateKind: 'feature-create', input: { productRef, membershipPredicate: 'contains', feature: { logicalId: 'feature.portal', title: 'Portal', payload: { status: 'draft' } }, requirements: [{ logicalId: 'requirement.portal', title: 'Portal works', payload: { kind: 'functional', status: 'draft', acceptanceCriteria: [{ id: 'AC-portal', statement: 'Portal works.' }], invariants: [{ id: 'INV-portal', statement: 'No unsafe access.' }] } }] } });
const currentProduct = { namespace: 'team', logicalId: productRef.logicalId, recordId: productRef.recordId, version: productRef.version, logicalType: 'product', isCurrent: true };
const context = (overrides = {}) => ({ namespace: 'team', records: { getHistory: vi.fn(async () => [currentProduct]) }, mutationPlans: { execute: vi.fn() }, ...overrides });

describe('B0051 aggregate validation substrate', () => {
  it('compiles the closed dispatcher/result schemas and executes every negative example', () => {
    const validator = new SchemaValidator();
    validator.assertCompilable(aggregateValidationInputSchema);
    validator.assertCompilable(aggregateValidationResultSchema);
    for (const example of aggregateValidationInputSchema['x-negativeExamples']) expect(validator.validate(aggregateValidationInputSchema, example.data).valid, example.name).toBe(false);
  });

  it('loads the aggregate validator from an isolated copied module without node_modules', () => {
    const fixture = mkdtempSync(join(tmpdir(), 'sdlc-aggregate-portability-'));
    const moduleRoot = join(process.cwd(), 'modules', 'sdlc', 'src');
    try {
      for (const file of ['AggregateValidation.mjs', 'AggregateCommandContract.mjs', 'FeatureAggregatePolicy.mjs', 'AggregateSchemaValidator.mjs']) {
        cpSync(join(moduleRoot, file), join(fixture, file));
      }
      const validationUrl = pathToFileURL(join(fixture, 'AggregateValidation.mjs')).href;
      const script = `import { validateAggregateInput } from ${JSON.stringify(validationUrl)};\nconst ref = { namespace: 'team', logicalId: 'product.portal', recordId: 'product-v1', version: 1 };\nconst input = { aggregateKind: 'feature-create', input: { productRef: ref, membershipPredicate: 'contains', feature: { logicalId: 'feature.portal', title: 'Portal', payload: { status: 'draft' } }, requirements: [{ logicalId: 'requirement.portal', title: 'Portal works', payload: { kind: 'functional', status: 'draft', acceptanceCriteria: [{ id: 'AC-portal', statement: 'Portal works.' }] } }] } };\nconst result = await validateAggregateInput(input, { namespace: 'team', records: { getHistory: async () => [{ ...ref, logicalType: 'product', isCurrent: true }] } });\nif (result.aggregateKind !== 'feature-create') process.exit(2);`;
      const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: fixture, encoding: 'utf8' });
      expect(result.status, result.stderr).toBe(0);
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });

  it('validates a feature aggregate through exact current product reads', async () => {
    const read = context();
    const result = await validateAggregateInput(featureInput(), read);
    expect(result.aggregateKind).toBe('feature-create');
    expect(result.refs).toEqual([{ namespace: 'team', logicalId: 'product.portal', recordId: 'product-v1', version: 1 }]);
    expect(read.records.getHistory).toHaveBeenCalledWith('product.portal', 'team');
  });

  it('preserves nested JSON Pointer paths and maps authority fields safely', () => {
    const errors = mapAggregateSchemaErrors([{ keyword: 'required', instancePath: '/input/requirements/0/payload', params: { missingProperty: 'acceptanceCriteria' }, message: 'must have required property' }, { keyword: 'additionalProperties', instancePath: '/input', params: { additionalProperty: 'approved' }, message: 'must NOT have additional properties' }]);
    expect(errors).toEqual(expect.arrayContaining([expect.objectContaining({ path: '/input/requirements/0/payload/acceptanceCriteria', code: 'REQUIRED_FIELD' }), expect.objectContaining({ path: '/input/approved', code: 'AUTHORITY_FIELD_FORBIDDEN' })]));
  });

  it.each([
    ['wrong namespace', { ...productRef, namespace: 'other' }, 'REFERENCE_NAMESPACE_MISMATCH'],
    ['wrong logical type', productRef, 'REFERENCE_TYPE_MISMATCH'],
    ['stale version', { ...productRef, recordId: 'product-v0', version: 0 }, 'REFERENCE_INVALID'],
    ['missing record', { ...productRef, logicalId: 'missing.product', recordId: 'missing-v1' }, 'REFERENCE_MISSING'],
  ])('rejects %s exact refs before a mutation', async (_name, ref, code) => {
    const read = context();
    const records = code === 'REFERENCE_TYPE_MISMATCH' ? { getHistory: vi.fn(async () => [{ ...currentProduct, logicalType: 'feature' }]) } : read.records;
    await expect(verifyExactReference(records, ref, { namespace: 'team', expectedType: 'product', path: '/input/productRef' })).rejects.toMatchObject({ details: { aggregate: { issues: expect.arrayContaining([expect.objectContaining({ code })]) } } });
    expect(read.mutationPlans.execute).not.toHaveBeenCalled();
  });

  it('never executes a mutation plan or writes during command validation', async () => {
    const [command] = createAggregateCommands();
    const read = context();
    await expect(command.run(featureInput(), read)).resolves.toMatchObject({ status: 'validated', persisted: false, dryRun: true });
    expect(read.mutationPlans.execute).not.toHaveBeenCalled();
    expect(read.records).not.toHaveProperty('create');
  });

  it('registers one distinct command with a closed command-file schema and explicit input parsing', () => {
    const [command] = createAggregateCommands();
    expect(command.name).toBe('sdlc aggregate validate');
    expect(command.command).toBe('sdlc aggregate validate');
    expect(command.supportsCommandFile).toBe(true);
    expect(command.inputSchema.additionalProperties).toBe(false);
    expect(command.parse({ 'aggregate-kind': 'feature-create', input: JSON.stringify(featureInput().input) })).toEqual(featureInput());
  });

  it('returns structured safe errors for invalid nested feature policy input', async () => {
    const input = featureInput();
    input.input.feature.payload.productBoundary = {};
    await expect(validateAggregateInput(input, context())).rejects.toMatchObject({ details: { aggregate: { code: 'SDLC_AGGREGATE_INVALID', nextAction: 'fix-input', issues: expect.arrayContaining([expect.objectContaining({ path: '/input/feature/payload/productBoundary' })]) } } });
  });
});