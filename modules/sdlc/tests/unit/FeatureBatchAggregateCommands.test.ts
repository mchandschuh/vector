import { describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { InMemoryCommandRegistry } from '../../../../src/core/cli/commandRegistry.js';
import { runCommandFiles } from '../../../../src/core/cli/commandFileRunner.js';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { createFeatureCreateBatchCommands, featureCreateBatchCommandSchema } from '../../src/AggregateMutationCommands.mjs';
import { buildAggregatePlan } from '../../src/AggregatePlanBuilder.mjs';
import { validateAggregateInput } from '../../src/AggregateValidation.mjs';

const productRef = { namespace: 'team', logicalId: 'product.portal', recordId: 'product-v1', version: 1 };
const feature = (logicalId: string, requirementId: string) => ({
  productRef,
  membershipPredicate: 'contains',
  feature: { logicalId, title: logicalId, payload: { status: 'draft' } },
  requirements: [{ logicalId: requirementId, title: requirementId, payload: { kind: 'functional', status: 'draft', acceptanceCriteria: [{ id: `AC-${requirementId.replaceAll('.', '-')}`, statement: `${requirementId} works.` }] } }],
});
const input = () => ({ sourceAuthority: 'agent-planner', sourceIdempotencyKey: 'feature-batch-v1', input: { features: [feature('feature.accounts', 'requirement.accounts'), feature('feature.portal', 'requirement.portal')] } });
const currentProduct = { ...productRef, logicalType: 'product', isCurrent: true };
const context = (overrides = {}) => ({
  namespace: 'team',
  dryRun: false,
  records: { getHistory: vi.fn(async (logicalId: string) => logicalId === 'product.portal' ? [currentProduct] : [{ namespace: 'team', logicalId, recordId: `${logicalId}-v1`, version: 1, logicalType: logicalId.startsWith('feature') ? 'feature' : 'requirement', isCurrent: true }]) },
  mutationPlans: {
    validate: vi.fn(async () => ({})),
    execute: vi.fn(async (plan: { operations: { ref: string; op: string; input: { logicalId?: string } }[] }) => ({ operationReceipts: plan.operations.map((operation) => ({ ref: operation.ref, op: operation.op, resultId: `${operation.input.logicalId ?? operation.ref}-v1` })) })),
  },
  ...overrides,
});

describe('B0051 atomic feature batch creation', () => {
  it('registers a closed batch schema and preserves one command-file-capable command', () => {
    const validator = new SchemaValidator();
    validator.assertCompilable(featureCreateBatchCommandSchema);
    expect(validator.validate(featureCreateBatchCommandSchema, input()).valid).toBe(true);
    for (const example of featureCreateBatchCommandSchema['x-negativeExamples']) expect(validator.validate(featureCreateBatchCommandSchema, example.data).valid, example.name).toBe(false);
    expect(createFeatureCreateBatchCommands().map((command) => ({ name: command.name, supportsCommandFile: command.supportsCommandFile }))).toEqual([{ name: 'sdlc feature create-batch', supportsCommandFile: true }]);
  });

  it('compiles multiple children into one deterministic plan with per-feature aliases', async () => {
    const validated = await validateAggregateInput({ aggregateKind: 'feature-create-batch', input: input().input }, context());
    const plan = buildAggregatePlan(validated, 'team');
    expect(plan.plan.operations).toHaveLength(8);
    expect(plan.plan.operations.map((operation) => operation.ref)).toEqual([
      'feature_feature_accounts_548ec5c7_feature',
      'feature_feature_accounts_548ec5c7_requirement_0',
      'feature_feature_portal_015656fd_feature',
      'feature_feature_portal_015656fd_requirement_0',
      'feature_feature_accounts_548ec5c7_feature_contains_requirement_0',
      'feature_feature_accounts_548ec5c7_product_contains_feature',
      'feature_feature_portal_015656fd_feature_contains_requirement_0',
      'feature_feature_portal_015656fd_product_contains_feature',
    ]);
    expect(plan.preview.operations.every((operation) => operation.effect.physicalIdentity === 'unallocated')).toBe(true);
  });

  it('persists the complete batch through one execution call and returns feature child results', async () => {
    const [command] = createFeatureCreateBatchCommands();
    const read = context();
    const result = await command.run(input(), read);
    expect(read.mutationPlans.validate).toHaveBeenCalledOnce();
    expect(read.mutationPlans.execute).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ status: 'created', persisted: true, operationCount: 8, children: [
      { ref: 'feature_feature_accounts_548ec5c7_feature', status: 'created', resultId: 'feature.accounts-v1' },
      { ref: 'feature_feature_portal_015656fd_feature', status: 'created', resultId: 'feature.portal-v1' },
    ] });
    expect(result.refs).toEqual(expect.arrayContaining([
      { namespace: 'team', logicalId: 'feature.accounts', recordId: 'feature.accounts-v1', version: 1 },
      { namespace: 'team', logicalId: 'requirement.accounts', recordId: 'requirement.accounts-v1', version: 1 },
      { namespace: 'team', logicalId: 'feature.portal', recordId: 'feature.portal-v1', version: 1 },
      { namespace: 'team', logicalId: 'requirement.portal', recordId: 'requirement.portal-v1', version: 1 },
    ]));
  });

  it('rejects duplicate cross-child identities before validation or execution', async () => {
    const [command] = createFeatureCreateBatchCommands();
    const duplicate = input();
    duplicate.input.features[1].feature.logicalId = duplicate.input.features[0].feature.logicalId;
    const read = context();
    await expect(command.run(duplicate, read)).rejects.toMatchObject({ details: { aggregate: { issues: [expect.objectContaining({ code: 'FEATURE_DUPLICATE_FEATURE_LOGICAL_ID' })] } } });
    expect(read.mutationPlans.validate).not.toHaveBeenCalled();
    expect(read.mutationPlans.execute).not.toHaveBeenCalled();
  });

  it('rejects cross-child symbolic references before validation or execution', async () => {
    const [command] = createFeatureCreateBatchCommands();
    const crossChild = input();
    crossChild.input.features[1].featureRef = { $planRef: 'feature_feature_accounts' };
    const read = context();
    await expect(command.run(crossChild, read)).rejects.toMatchObject({ details: { aggregate: { issues: [expect.objectContaining({ code: 'UNKNOWN_FIELD', path: '/input/features/1/featureRef' })] } } });
    expect(read.mutationPlans.validate).not.toHaveBeenCalled();
    expect(read.mutationPlans.execute).not.toHaveBeenCalled();
  });

  it('uses one complete-batch idempotency identity for replay and conflict', async () => {
    const [command] = createFeatureCreateBatchCommands();
    const seen = new Map<string, string>();
    const read = context({ mutationPlans: {
      validate: vi.fn(async () => ({})),
      execute: vi.fn(async (plan: { idempotency: { key: string; canonicalPlanFingerprint: string }; operations: { ref: string; op: string; input: { logicalId?: string } }[] }) => {
        const previous = seen.get(plan.idempotency.key);
        if (previous && previous !== plan.idempotency.canonicalPlanFingerprint) throw Object.assign(new Error('conflict'), { code: 'MUTATION_PLAN_CONFLICT' });
        seen.set(plan.idempotency.key, plan.idempotency.canonicalPlanFingerprint);
        return { operationReceipts: plan.operations.map((operation) => ({ ref: operation.ref, op: operation.op, resultId: `${operation.input.logicalId ?? operation.ref}-v1` })) };
      }),
    } });
    const first = await command.run(input(), read);
    const replay = await command.run(input(), read);
    expect(replay.planFingerprint).toBe(first.planFingerprint);
    expect(read.mutationPlans.execute).toHaveBeenCalledTimes(2);

    const changed = input();
    changed.input.features[0].feature.title = 'Accounts changed';
    await expect(command.run(changed, read)).rejects.toMatchObject({ details: { aggregate: { code: 'SDLC_AGGREGATE_CONFLICT', issues: [expect.objectContaining({ code: 'IDEMPOTENCY_CONFLICT' })] } } });
    expect(read.mutationPlans.execute).toHaveBeenCalledTimes(3);
  });

  it('does not execute in dry-run and leaves failed execution to the atomic core boundary', async () => {
    const [command] = createFeatureCreateBatchCommands();
    const dryRun = context({ dryRun: true });
    await expect(command.run(input(), dryRun)).resolves.toMatchObject({ status: 'planned', persisted: false, dryRun: true, operationCount: 8 });
    expect(dryRun.mutationPlans.execute).not.toHaveBeenCalled();

    const failed = context({ mutationPlans: { validate: vi.fn(async () => ({})), execute: vi.fn(async () => { throw new Error('child relationship failed'); }) } });
    await expect(command.run(input(), failed)).rejects.toMatchObject({ details: { aggregate: { code: 'SDLC_AGGREGATE_INVALID' } } });
    expect(failed.mutationPlans.execute).toHaveBeenCalledOnce();
  });

  it('keeps command-file entries sequential rather than claiming cross-entry atomicity', async () => {
    const [command] = createFeatureCreateBatchCommands();
    const registry = new InMemoryCommandRegistry();
    registry.register(command);
    const directory = await mkdtemp(join(tmpdir(), 'vdb-feature-batch-'));
    const path = join(directory, 'commands.json');
    const read = context();
    try {
      await writeFile(path, JSON.stringify([
        { command: command.name, args: { input: JSON.stringify(input()) } },
        { command: command.name, args: { input: JSON.stringify({ ...input(), sourceIdempotencyKey: 'feature-batch-v2' }) } },
      ]));
      const result = await runCommandFiles([path], registry, { runtimeContext: read as never });
      expect(result).toHaveLength(2);
      expect(read.mutationPlans.execute).toHaveBeenCalledTimes(2);
      expect(read.mutationPlans.execute.mock.invocationCallOrder[0]).toBeLessThan(read.mutationPlans.execute.mock.invocationCallOrder[1]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});