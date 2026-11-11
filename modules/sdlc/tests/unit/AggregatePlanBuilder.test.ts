import { describe, expect, it, vi } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { aggregateResultSchema } from '../../src/AggregateCommandContract.mjs';
import { buildAggregatePlan } from '../../src/AggregatePlanBuilder.mjs';
import { createAggregateCommands } from '../../src/AggregateCommands.mjs';
import { validateAggregateInput } from '../../src/AggregateValidation.mjs';

const productRef = { namespace: 'team', logicalId: 'product.portal', recordId: 'product-v1', version: 1 };
const currentProduct = { ...productRef, logicalType: 'product', isCurrent: true };
const requirement = (logicalId: string, id: string) => ({ logicalId, title: logicalId, payload: { kind: 'functional', status: 'draft', acceptanceCriteria: [{ id, statement: `${logicalId} works.` }] } });
const featureInput = (requirements = [requirement('requirement.b', 'AC-B'), requirement('requirement.a', 'AC-A')]) => ({ aggregateKind: 'feature-create', input: { productRef, membershipPredicate: 'contains', feature: { logicalId: 'feature.portal', title: 'Portal', payload: { status: 'draft' } }, requirements } });
const context = () => ({ namespace: 'team', records: { getHistory: vi.fn(async () => [currentProduct]) }, mutationPlans: { validate: vi.fn(async (plan) => ({ operationRefs: plan.operations.map((operation: { ref: string }) => operation.ref), operationCount: plan.operations.length })), execute: vi.fn() } });

describe('B0051 deterministic aggregate plan previews', () => {
  it('produces a stable golden operation order and fingerprint when equivalent requirements are reordered', async () => {
    const first = await validateAggregateInput(featureInput(), context());
    const second = await validateAggregateInput(featureInput([...featureInput().input.requirements].reverse()), context());
    const left = buildAggregatePlan(first, 'team');
    const right = buildAggregatePlan(second, 'team');
    expect(left.fingerprint).toBe(right.fingerprint);
    expect(left.plan.operations.map((operation) => `${operation.op}:${operation.ref}`)).toEqual([
      'create-record:feature',
      'create-record:requirement_0',
      'create-record:requirement_1',
      'create-relationship:feature_contains_requirement_0',
      'create-relationship:feature_contains_requirement_1',
      'create-relationship:product_contains_feature',
    ]);
  });

  it('changes the semantic fingerprint when a requirement statement changes', async () => {
    const original = await validateAggregateInput(featureInput(), context());
    const changedInput = featureInput();
    changedInput.input.requirements[0].payload.acceptanceCriteria[0].statement = 'A materially different requirement.';
    const changed = await validateAggregateInput(changedInput, context());
    expect(buildAggregatePlan(original, 'team').fingerprint).not.toBe(buildAggregatePlan(changed, 'team').fingerprint);
  });

  it('keeps repository bootstrap symbolic payload dependencies visible without allocating IDs', async () => {
    const repository = { logicalId: 'repository.portal', title: 'Portal', payload: { canonicalUrl: 'https://example.invalid/portal.git', objectFormat: 'sha256' } };
    const boundary = {
      intendedUsers: [{ id: 'operator', description: 'Operator.' }],
      desiredOutcome: { statement: 'Plan.', observableResult: 'Inspect.' },
      v1Inclusions: [{ id: 'scope', description: 'Scope.' }],
      explicitExclusions: [],
      authority: { kind: 'human', id: 'owner' },
      repositoryDisposition: { state: 'bound', repository: { $planRef: 'repository' }, branch: 'main' },
    };
    const product = { logicalId: 'product.portal', title: 'Portal', payload: { kind: 'digital', status: 'draft', productBoundary: boundary } };
    const input = { aggregateKind: 'repository-bootstrap', input: { repository, product } };
    const records = { getHistory: vi.fn(async () => []) };
    const validated = await validateAggregateInput(input, { namespace: 'team', records });
    const plan = buildAggregatePlan(validated, 'team');
    expect(plan.preview.dependencies).toContainEqual({ from: 'product', to: 'repository', kind: 'symbolic-reference' });
    expect(plan.preview.operations.every((operation) => operation.effect.physicalIdentity === 'unallocated')).toBe(true);
    expect(plan.plan.operations.find((operation) => operation.ref === 'product')?.input.payload.productBoundary.repositoryDisposition.repository).toEqual({ $planRef: 'repository' });
  });

  it('uses only mutationPlans.validate and returns a schema-valid dry-run result', async () => {
    const command = createAggregateCommands().find((entry) => entry.name === 'sdlc aggregate plan')!;
    const read = context();
    const result = await command.run(featureInput(), read);
    const validation = new SchemaValidator().validate(aggregateResultSchema, result);
    expect(validation.valid).toBe(true);
    expect(result).toMatchObject({ status: 'planned', persisted: false, dryRun: true, plan: { physicalIds: 'unallocated' } });
    expect(read.mutationPlans.validate).toHaveBeenCalledOnce();
    expect(read.mutationPlans.execute).not.toHaveBeenCalled();
  });
});