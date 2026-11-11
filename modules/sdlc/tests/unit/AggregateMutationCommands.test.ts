import { describe, expect, it, vi } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { createFeatureCreateBatchCommands, createFeatureCreateCommands, createRepositoryBootstrapCommands, repositoryBootstrapCommandSchema } from '../../src/AggregateMutationCommands.mjs';

const repositoryInput = () => ({
  sourceAuthority: 'agent-planner',
  sourceIdempotencyKey: 'bootstrap-portal-v1',
  input: { repository: { logicalId: 'repository.portal', title: 'Portal repository', payload: { canonicalUrl: 'https://example.invalid/portal.git', objectFormat: 'sha256' } } },
});
const repositoryHistory = (recordId = 'repo-record-v1') => [{ namespace: 'team', logicalId: 'repository.portal', recordId, version: 1, logicalType: 'repository', isCurrent: true }];
const context = (overrides = {}) => ({ namespace: 'team', dryRun: false, records: { getHistory: vi.fn(async () => repositoryHistory()) }, mutationPlans: { validate: vi.fn(async () => ({ operationRefs: ['repository'], operationCount: 1 })), execute: vi.fn(async () => ({ operationReceipts: [{ ref: 'repository', op: 'create-record', resultId: 'repo-record-v1' }] })) }, ...overrides });

describe('B0051 repository bootstrap aggregate mutation', () => {
  it('compiles a closed schema with executable negative examples', () => {
    const validator = new SchemaValidator();
    validator.assertCompilable(repositoryBootstrapCommandSchema);
    for (const example of repositoryBootstrapCommandSchema['x-negativeExamples']) expect(validator.validate(repositoryBootstrapCommandSchema, example.data).valid, example.name).toBe(false);
  });

  it('validates and plans dry-run without executing or allocating', async () => {
    const [command] = createRepositoryBootstrapCommands();
    const read = context({ dryRun: true });
    const result = await command.run(repositoryInput(), read);
    expect(result).toMatchObject({ status: 'planned', persisted: false, dryRun: true, operationCount: 1, plan: { physicalIds: 'unallocated' } });
    expect(read.mutationPlans.validate).toHaveBeenCalledOnce();
    expect(read.mutationPlans.execute).not.toHaveBeenCalled();
  });

  it('executes one plan with explicit idempotency and returns exact created refs', async () => {
    const [command] = createRepositoryBootstrapCommands();
    const read = context();
    const result = await command.run(repositoryInput(), read);
    expect(result).toMatchObject({ status: 'created', persisted: true, dryRun: false, refs: [{ logicalId: 'repository.portal', recordId: 'repo-record-v1', version: 1 }] });
    const submitted = read.mutationPlans.execute.mock.calls[0][0];
    expect(submitted.idempotency).toEqual({ namespace: 'team', sourceAuthority: 'agent-planner', key: 'bootstrap-portal-v1', canonicalPlanFingerprint: result.planFingerprint });
    expect(submitted.operations).toHaveLength(1);
  });

  it('maps idempotency conflict and invalid plan outcomes to safe aggregate envelopes', async () => {
    const [command] = createRepositoryBootstrapCommands();
    const conflict = context({ mutationPlans: { validate: vi.fn(async () => ({})), execute: vi.fn(async () => { throw Object.assign(new Error('conflict'), { code: 'MUTATION_PLAN_CONFLICT' }); }) } });
    await expect(command.run(repositoryInput(), conflict)).rejects.toMatchObject({ details: { aggregate: { code: 'SDLC_AGGREGATE_CONFLICT', nextAction: 'use-new-idempotency-key', issues: [expect.objectContaining({ code: 'IDEMPOTENCY_CONFLICT' })] } } });
    const invalid = context({ mutationPlans: { validate: vi.fn(async () => { throw Object.assign(new Error('invalid'), { code: 'MUTATION_PLAN_INVALID', issues: ['duplicate alias'] }); }), execute: vi.fn() } });
    await expect(command.run(repositoryInput(), invalid)).rejects.toMatchObject({ details: { aggregate: { code: 'SDLC_AGGREGATE_INVALID', nextAction: 'fix-input', issues: [expect.objectContaining({ code: 'MUTATION_PLAN_INVALID' })] } } });
    expect(invalid.mutationPlans.execute).not.toHaveBeenCalled();
  });

  it('registers the feature mutation sibling without changing the validation command', () => {
    expect(createRepositoryBootstrapCommands().map((command) => command.name)).toEqual(['sdlc repository bootstrap']);
    expect(createFeatureCreateCommands().map((command) => command.name)).toEqual(['sdlc feature create']);
    expect(createFeatureCreateBatchCommands().map((command) => command.name)).toEqual(['sdlc feature create-batch']);
  });
});